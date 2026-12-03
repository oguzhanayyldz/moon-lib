import { isPrivateHost, isPrivateAddress, assertPublicHost, createSafeLookup, PrivateHostError } from '../utils/ssrfGuard.util';

/**
 * UC-3443 — SSRF denetimi tek kaynak (moon-lib). Girdi tablosu UC-3397 / RV2314-2 (Zoe) testlerinden taşındı.
 * Ağa ÇIKILMAZ: DNS her testte taklit edilir.
 */
const PRIVATE_INPUTS = [
    '[::ffff:127.0.0.1]', // IPv4-mapped loopback (noktalı)
    '[::ffff:7f00:1]', // IPv4-mapped loopback (hex)
    '[::ffff:0:a00:1]', // IPv4-translated 10.0.0.1 (RFC 2765)
    '[::127.0.0.1]', // IPv4-compatible loopback
    '[0:0:0:0:0:ffff:a9fe:a9fe]', // IPv4-mapped 169.254.169.254 (metadata), açık biçim
    '0x7f.1', // hex/kısa IPv4 → 127.0.0.1
    '2130706433', // ondalık IPv4 → 127.0.0.1
    '127.1', // kısa IPv4 → 127.0.0.1
    '[::1]', // IPv6 loopback
    '[fe80::1]', // IPv6 link-local
    '[fd12:3456::1]', // IPv6 ULA
    '[64:ff9b::a9fe:a9fe]' // NAT64 içine gömülü metadata IPv4
];

const PUBLIC_INPUTS = ['store.example.com', '[2606:4700::1111]', '[::ffff:8.8.8.8]', '203.0.113.10'];

type Addr = { address: string; family: number };

describe('isPrivateHost (bayt düzeyi)', () => {
    it.each(PRIVATE_INPUTS)('%s → özel/döngü/link-local sayılır', (input) => {
        expect(isPrivateHost(new URL(`https://${input}/`).hostname)).toBe(true);
    });

    it.each(PUBLIC_INPUTS)('%s → herkese açık sayılır', (input) => {
        expect(isPrivateHost(new URL(`https://${input}/`).hostname)).toBe(false);
    });

    it('localhost ve 0.0.0.0 reddedilir', () => {
        expect(isPrivateHost('localhost')).toBe(true);
        expect(isPrivateHost('0.0.0.0')).toBe(true);
    });

    it.each(['localhost.', 'LOCALHOST.', 'foo.localhost', 'a.b.localhost', 'foo.localhost.'])('%s → özel sayılır (RV2314-2)', (host) => {
        expect(isPrivateHost(host)).toBe(true);
    });

    it.each(['notlocalhost.com', 'localhost.example.com', 'mylocalhost', 'shop.example.com'])('%s → herkese açık sayılır (RV2314-2)', (host) => {
        expect(isPrivateHost(host)).toBe(false);
    });
});

describe('isPrivateAddress (çözümlenmiş adres)', () => {
    it.each(['127.0.0.1', '10.1.2.3', '100.64.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1'])('%s → özel', (ip) => {
        expect(isPrivateAddress(ip)).toBe(true);
    });

    it.each(['8.8.8.8', '203.0.113.10', '2606:4700::1111'])('%s → herkese açık', (ip) => {
        expect(isPrivateAddress(ip)).toBe(false);
    });

    it('IP olmayan metin güvenli sayılmaz', () => {
        expect(isPrivateAddress('not-an-ip')).toBe(true);
    });
});

describe('assertPublicHost (DNS sonrası denetim)', () => {
    const fake = (addrs: Addr[]) => jest.fn().mockResolvedValue(addrs);

    it('127.0.0.1.nip.io → 127.0.0.1 çözülür → RED', async () => {
        const lookup = fake([{ address: '127.0.0.1', family: 4 }]);
        await expect(assertPublicHost('127.0.0.1.nip.io', { lookup })).rejects.toMatchObject({ code: 'private_resolved' });
        expect(lookup).toHaveBeenCalledWith('127.0.0.1.nip.io');
    });

    it('çözülen adreslerden biri bile iç ise RED', async () => {
        const lookup = fake([
            { address: '8.8.8.8', family: 4 },
            { address: '169.254.169.254', family: 4 }
        ]);
        await expect(assertPublicHost('mixed.example.com', { lookup })).rejects.toBeInstanceOf(PrivateHostError);
    });

    it('IPv6 link-local çözümü RED', async () => {
        await expect(assertPublicHost('v6.example.com', { lookup: fake([{ address: 'fe80::1', family: 6 }]) })).rejects.toMatchObject({ code: 'private_resolved' });
    });

    it('herkese açık çözüm geçer', async () => {
        await expect(assertPublicHost('shop.example.com', { lookup: fake([{ address: '203.0.113.10', family: 4 }]) })).resolves.toBeUndefined();
    });

    it('IP literal özelse DNS çağrılmadan RED', async () => {
        const lookup = fake([]);
        await expect(assertPublicHost('[::1]', { lookup })).rejects.toMatchObject({ code: 'private_literal' });
        expect(lookup).not.toHaveBeenCalled();
    });

    it('localhost adı DNS çağrılmadan RED', async () => {
        const lookup = fake([]);
        await expect(assertPublicHost('foo.localhost', { lookup })).rejects.toMatchObject({ code: 'private_literal' });
        expect(lookup).not.toHaveBeenCalled();
    });

    it('herkese açık IP literal DNS çağrılmadan geçer', async () => {
        const lookup = fake([]);
        await expect(assertPublicHost('203.0.113.10', { lookup })).resolves.toBeUndefined();
        expect(lookup).not.toHaveBeenCalled();
    });

    it('çözümleme hatası → unresolvable (çağıran karar verir)', async () => {
        const lookup = jest.fn().mockRejectedValue(new Error('ENOTFOUND'));
        await expect(assertPublicHost('nope.example.com', { lookup })).rejects.toMatchObject({ code: 'unresolvable' });
    });

    it('boş çözüm → unresolvable', async () => {
        await expect(assertPublicHost('empty.example.com', { lookup: fake([]) })).rejects.toMatchObject({ code: 'unresolvable' });
    });
});

describe('createSafeLookup (bağlantı anı, rebinding)', () => {
    const baseReturning = (addrs: Addr[]) => ((_h: string, _o: unknown, cb: (e: Error | null, a?: Addr[]) => void) => cb(null, addrs)) as never;

    it('iç IP çözülen ad reddedilir', (done) => {
        createSafeLookup(baseReturning([{ address: '127.0.0.1', family: 4 }]))('rebind.example.com', {}, (err: any) => {
            expect(err).toBeInstanceOf(PrivateHostError);
            expect(err.code).toBe('private_resolved');
            done();
        });
    });

    it('herkese açık adres all:false ile tek adres döner', (done) => {
        createSafeLookup(baseReturning([{ address: '203.0.113.10', family: 4 }]))('ok.example.com', {}, (err: any, address: any, family: any) => {
            expect(err).toBeNull();
            expect(address).toBe('203.0.113.10');
            expect(family).toBe(4);
            done();
        });
    });

    it('all:true liste döner', (done) => {
        const list = [{ address: '203.0.113.10', family: 4 }];
        createSafeLookup(baseReturning(list))('ok.example.com', { all: true }, (err: any, addrs: any) => {
            expect(err).toBeNull();
            expect(addrs).toEqual(list);
            done();
        });
    });

    it('temel çözümleyici hatası aynen iletilir', (done) => {
        const base = ((_h: string, _o: unknown, cb: (e: Error) => void) => cb(new Error('boom'))) as never;
        createSafeLookup(base)('x.example.com', {}, (err: any) => {
            expect(err.message).toBe('boom');
            done();
        });
    });
});

describe('UC-FX-3443 düzeltmeleri', () => {
    const baseReturning = (addrs: Addr[]) => ((_h: string, _o: unknown, cb: (e: Error | null, a?: Addr[]) => void) => cb(null, addrs)) as never;

    // RV3443-5: DNS yanıt vermezse thread pool / istek asılı kalmasın
    it('DNS yanıt vermezse zaman aşımında unresolvable', async () => {
        const hang = () => new Promise<Addr[]>(() => undefined);
        const started = Date.now();
        await expect(assertPublicHost('slow.example.com', { lookup: hang, timeoutMs: 50 })).rejects.toMatchObject({ code: 'unresolvable' });
        expect(Date.now() - started).toBeLessThan(1000);
    });

    it('zaman aşımı süresinden önce yanıt gelirse normal denetim sürer', async () => {
        const quick = async () => [{ address: '203.0.113.10', family: 4 }];
        await expect(assertPublicHost('ok.example.com', { lookup: quick, timeoutMs: 500 })).resolves.toBeUndefined();
        const priv = async () => [{ address: '10.0.0.5', family: 4 }];
        await expect(assertPublicHost('bad.example.com', { lookup: priv, timeoutMs: 500 })).rejects.toMatchObject({ code: 'private_resolved' });
    });

    // RV3443-6: boş liste → TypeError değil ENOTFOUND (allowPrivate açıkken de)
    it('allowPrivate açıkken boş liste ENOTFOUND hatası verir (TypeError değil)', (done) => {
        createSafeLookup(baseReturning([]), () => true)('empty.example.com', {}, (err: any) => {
            expect(err).toBeInstanceOf(Error);
            expect(err).not.toBeInstanceOf(TypeError);
            expect(err.code).toBe('ENOTFOUND');
            done();
        });
    });

    it('allowPrivate kapalıyken boş liste de ENOTFOUND (iç adres reddi değil)', (done) => {
        createSafeLookup(baseReturning([]))('empty.example.com', {}, (err: any) => {
            expect(err.code).toBe('ENOTFOUND');
            done();
        });
    });

    // RV3443-6: sayısal options = family
    it('sayısal options (family) temel çözümleyiciye family olarak iletilir', (done) => {
        const seen: any[] = [];
        const base = ((_h: string, o: unknown, cb: (e: Error | null, a?: Addr[]) => void) => {
            seen.push(o);
            cb(null, [{ address: '2606:4700::1111', family: 6 }]);
        }) as never;
        createSafeLookup(base)('v6.example.com', 6, (err: any, address: any, family: any) => {
            expect(err).toBeNull();
            expect(seen[0]).toMatchObject({ family: 6, all: true });
            expect(address).toBe('2606:4700::1111');
            expect(family).toBe(6);
            done();
        });
    });
});
