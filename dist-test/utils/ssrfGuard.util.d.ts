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
export declare class PrivateHostError extends Error {
    readonly code: PrivateHostErrorCode;
    readonly hostname: string;
    constructor(code: PrivateHostErrorCode, hostname: string, message?: string);
}
export type LookupResult = {
    address: string;
    family: number;
};
export type LookupFn = (hostname: string) => Promise<LookupResult[]>;
/** RV3443-5: yanıt vermeyen DNS sunucusu libuv thread pool'unu (varsayılan 4) doldurmasın; süre aşılınca `unresolvable`. */
export declare const DEFAULT_LOOKUP_TIMEOUT_MS = 3000;
/** Çözümlenmiş bir IP adresi özel/ayrılmış mı. IP olmayan metin güvenli sayılmaz (true). */
export declare function isPrivateAddress(ip: string): boolean;
/**
 * Senkron, DNS'siz denetim: IP literal özel mi, ya da ad `localhost` / `*.localhost` (RFC 6761) mı.
 * Herkese açık görünen bir ad iç IP'ye çözülebilir; onu `assertPublicHost` yakalar.
 */
export declare function isPrivateHost(rawHostname: string): boolean;
/**
 * DNS SONRASI denetim. Özel IP literal / localhost → `private_literal` (DNS'e gidilmez). Herkese açık IP literal geçer.
 * Alan adı çözülür; adreslerden biri bile iç/ayrılmış ise `private_resolved`. Çözümleme hatası ya da boş sonuç →
 * `unresolvable`: kapı kapalı kalsın mı (bağlanılacaksa evet) yoksa geçsin mi (yalnız yönlendirme) çağıranın kararıdır.
 * `lookup` testte taklit edilir; varsayılan `dns.promises.lookup(all:true)`.
 */
export declare function assertPublicHost(rawHostname: string, opts?: {
    lookup?: LookupFn;
    timeoutMs?: number;
}): Promise<void>;
type LookupCallback = (err: NodeJS.ErrnoException | Error | null, address?: any, family?: number) => void;
export type NodeLookup = (hostname: string, options: any, callback: LookupCallback) => void;
/**
 * Bağlantı ANINDA hedefi denetleyen `lookup` (DNS rebinding): ön denetim ile istemcinin bağlanırken yaptığı çözümleme
 * ayrı olduğundan saldırgan DNS ilk yanıtta herkese açık, ikincide iç IP döndürebilir. `http(s).Agent({ lookup })` ile
 * verilirse soket tam bu çözümlemenin adresine bağlanır. Adreslerden biri bile iç ise `PrivateHostError` ile reddedilir.
 * `allowPrivate()` true dönerse (yalnız yerel e2e/test) denetim atlanır.
 */
export declare function createSafeLookup(base?: NodeLookup, allowPrivate?: () => boolean): NodeLookup;
export {};
//# sourceMappingURL=ssrfGuard.util.d.ts.map