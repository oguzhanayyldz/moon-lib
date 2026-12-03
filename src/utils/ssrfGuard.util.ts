import dns from 'dns';
import net from 'net';

/**
 * UC-3443 — SSRF denetimi için TEK KAYNAK (daha önce integration, woocommerce ve Mikro ERP'de üç kopyaydı).
 *
 * Katmanlar:
 *  1. `isPrivateHost(hostname)`   — SENKRON, DNS'siz: IP literal (bayt düzeyi) ve `localhost` / `*.localhost`.
 *  2. `isPrivateAddress(ip)`      — çözümlenmiş bir adres iç/ayrılmış mı (IP olmayan metin güvenli sayılmaz).
 *  3. `assertPublicHost(host)`    — DNS SONRASI denetim: ad çözülür, adreslerden biri bile iç ise reddedilir
 *                                   (`127.0.0.1.nip.io` gibi herkese açık görünen ad → iç IP).
 *  4. `createSafeLookup(base)`    — bağlantı ANI denetimi (DNS rebinding): http(s).Agent `lookup` seçeneğine verilir;
 *                                   soket, denetlenen adresin AYNISINA bağlanır.
 *
 * NEDEN regex değil: `new URL(...).hostname` IPv6'yı KÖŞELİ PARANTEZLE ve sıkıştırılmış döndürür
 * (`[::ffff:127.0.0.1]` → `[::ffff:7f00:1]`). Adres `net.isIP` ile tanınır, IPv6 16 bayta açılır ve gömülü IPv4
 * (mapped, translated, compat, NAT64, 6to4) ayrıca denetlenir. IPv4'ün kısa/hex/ondalık biçimlerini (`127.1`,
 * `0x7f.1`, `2130706433`) WHATWG URL ayrıştırıcısı zaten noktalı dörtlüye normalize eder.
 *
 * Aralıklar Mikro ERP `service-url.ts` (UC-2511R B1 / UC-2575 B8) ile birebir aynıdır.
 */

export type PrivateHostErrorCode = 'private_literal' | 'private_resolved' | 'unresolvable';

/** Denetim reddi. `code`: IP literal/localhost, iç adrese çözülme ya da çözümlenememe. */
export class PrivateHostError extends Error {
    constructor(
        public readonly code: PrivateHostErrorCode,
        public readonly hostname: string,
        message?: string
    ) {
        super(message ?? `SSRF denetimi: ${hostname} reddedildi (${code})`);
        this.name = 'PrivateHostError';
    }
}

export type LookupResult = { address: string; family: number };
export type LookupFn = (hostname: string) => Promise<LookupResult[]>;

const defaultLookup: LookupFn = (hostname) => dns.promises.lookup(hostname, { all: true, verbatim: true });

/** RV3443-5: yanıt vermeyen DNS sunucusu libuv thread pool'unu (varsayılan 4) doldurmasın; süre aşılınca `unresolvable`. */
export const DEFAULT_LOOKUP_TIMEOUT_MS = 3000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('dns_timeout')), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const stripHost = (raw: string): string => raw.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');

/** IPv4 adresinin özel, döngü, yerel bağlantı, CGNAT, çoklu yayın ya da ayrılmış aralıkta olup olmadığı */
function isPrivateIPv4(ip: string): boolean {
    const p = ip.split('.').map(Number);
    if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return true;
    const [a, b] = p;
    return (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 100 && b >= 64 && b <= 127) || // CGNAT
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 192 && b === 0 && p[2] === 0) ||
        (a === 198 && (b === 18 || b === 19)) ||
        a >= 224 // çoklu yayın + ayrılmış
    );
}

/** IPv6 adresini 16 baytlık diziye açar (`::` kısaltması ve sondaki noktalı IPv4 dahil). Geçersizse null. */
function parseIPv6(ip: string): number[] | null {
    let v = ip.toLowerCase();
    const zone = v.indexOf('%');
    if (zone !== -1) v = v.slice(0, zone);
    const dotted = v.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
    if (dotted) {
        const o = dotted[2].split('.').map(Number);
        if (o.length !== 4 || o.some((n) => !(n >= 0 && n <= 255))) return null;
        v = `${dotted[1]}${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`;
    }
    const halves = v.split('::');
    if (halves.length > 2) return null;
    const toGroups = (s: string) => (s === '' ? [] : s.split(':'));
    const head = toGroups(halves[0]);
    const tail = halves.length === 2 ? toGroups(halves[1]) : [];
    const missing = 8 - head.length - tail.length;
    if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
    const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail];
    if (groups.length !== 8) return null;
    const bytes: number[] = [];
    for (const g of groups) {
        if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
        const n = parseInt(g, 16);
        bytes.push(n >> 8, n & 0xff);
    }
    return bytes;
}

const embeddedV4 = (b: number[], at: number): string => `${b[at]}.${b[at + 1]}.${b[at + 2]}.${b[at + 3]}`;

function isPrivateIPv6(ip: string): boolean {
    const b = parseIPv6(ip);
    if (!b) return true; // ayrıştırılamayan adres güvenli sayılmaz
    const zero = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
    if (zero(0, 12)) return true; // ::, ::1 ve IPv4-compatible (::a.b.c.d, kullanımdan kalktı)
    if (zero(0, 10) && b[10] === 0xff && b[11] === 0xff) return isPrivateIPv4(embeddedV4(b, 12)); // ::ffff:a.b.c.d
    if (zero(0, 8) && b[8] === 0xff && b[9] === 0xff && b[10] === 0x00 && b[11] === 0x00) return isPrivateIPv4(embeddedV4(b, 12)); // ::ffff:0:a.b.c.d
    if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) {
        // NAT64 64:ff9b::/96 ve 64:ff9b:1::/48
        if (zero(4, 12)) return isPrivateIPv4(embeddedV4(b, 12));
        if (b[4] === 0x00 && b[5] === 0x01) return true;
    }
    if (b[0] === 0x20 && b[1] === 0x02) return isPrivateIPv4(embeddedV4(b, 2)); // 6to4
    if (b[0] === 0x20 && b[1] === 0x01 && ((b[2] === 0x00 && b[3] === 0x00) || (b[2] === 0x0d && b[3] === 0xb8))) return true; // Teredo + belgeleme
    if ((b[0] & 0xfe) === 0xfc) return true; // fc00::/7 ULA
    if (b[0] === 0xfe) return true; // fe00::/8 (fe80::/10 ve fec0::/10 dahil)
    if (b[0] === 0xff) return true; // çoklu yayın
    return false;
}

/** Çözümlenmiş bir IP adresi özel/ayrılmış mı. IP olmayan metin güvenli sayılmaz (true). */
export function isPrivateAddress(ip: string): boolean {
    const family = net.isIP(ip);
    if (family === 4) return isPrivateIPv4(ip);
    if (family === 6) return isPrivateIPv6(ip);
    return true;
}

/**
 * Senkron, DNS'siz denetim: IP literal özel mi, ya da ad `localhost` / `*.localhost` (RFC 6761) mı.
 * Herkese açık görünen bir ad iç IP'ye çözülebilir; onu `assertPublicHost` yakalar.
 */
export function isPrivateHost(rawHostname: string): boolean {
    const host = stripHost(rawHostname);
    if (host === 'localhost' || host.endsWith('.localhost')) return true;
    const family = net.isIP(host);
    if (family === 4) return isPrivateIPv4(host);
    if (family === 6) return isPrivateIPv6(host);
    return false;
}

/**
 * DNS SONRASI denetim. Özel IP literal / localhost → `private_literal` (DNS'e gidilmez). Herkese açık IP literal geçer.
 * Alan adı çözülür; adreslerden biri bile iç/ayrılmış ise `private_resolved`. Çözümleme hatası ya da boş sonuç →
 * `unresolvable`: kapı kapalı kalsın mı (bağlanılacaksa evet) yoksa geçsin mi (yalnız yönlendirme) çağıranın kararıdır.
 * `lookup` testte taklit edilir; varsayılan `dns.promises.lookup(all:true)`.
 */
export async function assertPublicHost(rawHostname: string, opts: { lookup?: LookupFn; timeoutMs?: number } = {}): Promise<void> {
    const host = stripHost(rawHostname);
    if (isPrivateHost(host)) throw new PrivateHostError('private_literal', host);
    if (net.isIP(host)) return;
    let addresses: LookupResult[];
    try {
        addresses = await withTimeout((opts.lookup ?? defaultLookup)(host), opts.timeoutMs ?? DEFAULT_LOOKUP_TIMEOUT_MS);
    } catch {
        throw new PrivateHostError('unresolvable', host);
    }
    if (!addresses || addresses.length === 0) throw new PrivateHostError('unresolvable', host);
    if (addresses.some((a) => isPrivateAddress(a.address))) throw new PrivateHostError('private_resolved', host);
}

type LookupCallback = (err: NodeJS.ErrnoException | Error | null, address?: any, family?: number) => void;
export type NodeLookup = (hostname: string, options: any, callback: LookupCallback) => void;

/**
 * Bağlantı ANINDA hedefi denetleyen `lookup` (DNS rebinding): ön denetim ile istemcinin bağlanırken yaptığı çözümleme
 * ayrı olduğundan saldırgan DNS ilk yanıtta herkese açık, ikincide iç IP döndürebilir. `http(s).Agent({ lookup })` ile
 * verilirse soket tam bu çözümlemenin adresine bağlanır. Adreslerden biri bile iç ise `PrivateHostError` ile reddedilir.
 * `allowPrivate()` true dönerse (yalnız yerel e2e/test) denetim atlanır.
 */
export function createSafeLookup(base: NodeLookup = dns.lookup as unknown as NodeLookup, allowPrivate: () => boolean = () => false): NodeLookup {
    return (hostname, options, callback) => {
        // RV3443-6: `lookup(host, 6, cb)` biçimi — sayısal options family'dir
        const opts = typeof options === 'number' ? { family: options } : typeof options === 'object' && options ? options : {};
        const wantAll = !!opts.all;
        base(hostname, { ...opts, all: true }, (err: any, addresses: any) => {
            if (err) return callback(err);
            const list: LookupResult[] = Array.isArray(addresses) ? addresses : [{ address: addresses, family: net.isIP(addresses) }];
            if (list.length === 0) {
                // boş liste: iç adres değil çözümleme hatası (gerçek dns.lookup da ENOTFOUND döner); allowPrivate'ta TypeError atılmasın
                const notFound: NodeJS.ErrnoException = new Error(`getaddrinfo ENOTFOUND ${hostname}`);
                notFound.code = 'ENOTFOUND';
                return callback(notFound);
            }
            if (!allowPrivate() && list.some((a) => isPrivateAddress(a.address))) {
                return callback(new PrivateHostError('private_resolved', hostname));
            }
            if (wantAll) return callback(null, list);
            return callback(null, list[0].address, list[0].family);
        });
    };
}
