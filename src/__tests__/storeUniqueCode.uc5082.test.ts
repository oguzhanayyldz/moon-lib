import { ObjectId } from 'bson';
import { createUniqueCode, mappingUniqueCode, priceUniqueCode } from '../common';

// Kaynak formüllerin birebir kopyası (origin/main): kimliksiz girdide yardımcı bunlarla aynı çıktıyı vermeli.
// catalog/src/models/catalogMapping.schema.ts: pre('save')
const legacyMapping = (i: any) =>
    createUniqueCode({ user: i.user, integrationName: i.integrationName, product: i.product, combination: i.combination, parentMapping: i.parentMapping });
// pricing/src/models/price.schema.ts: pre('save')
const legacyPrice = (i: any) =>
    createUniqueCode({ user: i.user, product: i.product, combination: i.combination, integrationName: i.integrationName });
// pricing/.../productPriceIntegrationUpdated.listener.ts: koşullu yayılım ile kurulan biçim
const legacyListenerPrice = (i: any) =>
    createUniqueCode({
        user: i.user,
        product: i.product,
        ...(i.combination ? { combination: i.combination } : {}),
        ...(i.integrationName ? { integrationName: i.integrationName } : {}),
    });

const U = '64b000000000000000000001';
const P = '64b0000000000000000000a1';
const V = '64b0000000000000000000b1';
const M = '64b0000000000000000000c1';
const S = '64b0000000000000000000d1';

describe('mappingUniqueCode (UC-5082)', () => {
    const rows: Array<{ ad: string; girdi: any }> = [
        { ad: 'tekil ürün eşleşmesi', girdi: { user: U, integrationName: 'trendyol', product: P } },
        { ad: 'ana ürün eşleşmesi', girdi: { user: U, integrationName: 'hepsiburada', product: P } },
        { ad: 'varyant eşleşmesi (combination + parentMapping)', girdi: { user: U, integrationName: 'trendyol', product: P, combination: V, parentMapping: M } },
        { ad: 'varyant, parentMapping yok', girdi: { user: U, integrationName: 'n11', product: P, combination: V } },
        { ad: 'null alanlar atlanır', girdi: { user: U, integrationName: 'amazon', product: P, combination: null, parentMapping: null } },
    ];

    it.each(rows)('kimliksiz: $ad eski formülle birebir aynı', ({ girdi }) => {
        expect(mappingUniqueCode(girdi)).toBe(legacyMapping(girdi));
        expect(mappingUniqueCode({ ...girdi, settingsId: undefined })).toBe(legacyMapping(girdi));
        expect(mappingUniqueCode({ ...girdi, settingsId: null })).toBe(legacyMapping(girdi));
        expect(mappingUniqueCode({ ...girdi, settingsId: '' })).toBe(legacyMapping(girdi));
        expect(mappingUniqueCode({ ...girdi, settingsId: '   ' })).toBe(legacyMapping(girdi));
    });

    it.each(rows)('kimlikli: $ad farklıdır ve kimlik SON alandır', ({ girdi }) => {
        const eski = legacyMapping(girdi);
        const yeni = mappingUniqueCode({ ...girdi, settingsId: S });
        expect(yeni).not.toBe(eski);
        expect(yeni).toBe(`${eski}-${S}`);
        expect(yeni.endsWith(`-${S}`)).toBe(true);
        expect(yeni.startsWith(S)).toBe(false);
    });

    it('farklı kimlikler farklı anahtar üretir', () => {
        const g = { user: U, integrationName: 'trendyol', product: P };
        expect(mappingUniqueCode({ ...g, settingsId: 'a' })).not.toBe(mappingUniqueCode({ ...g, settingsId: 'b' }));
    });

    it('kimlikteki kenar boşluğu kırpılır', () => {
        const g = { user: U, integrationName: 'trendyol', product: P };
        expect(mappingUniqueCode({ ...g, settingsId: ` ${S} ` })).toBe(mappingUniqueCode({ ...g, settingsId: S }));
    });
});

describe('priceUniqueCode (UC-5082)', () => {
    const rows: Array<{ ad: string; girdi: any }> = [
        { ad: 'sistem fiyatı, ürün', girdi: { user: U, product: P } },
        { ad: 'sistem fiyatı, varyant', girdi: { user: U, product: P, combination: V } },
        { ad: 'platform fiyatı, ürün', girdi: { user: U, product: P, integrationName: 'trendyol' } },
        { ad: 'platform fiyatı, varyant', girdi: { user: U, product: P, combination: V, integrationName: 'amazon' } },
        { ad: 'undefined alanlar atlanır', girdi: { user: U, product: P, combination: undefined, integrationName: undefined } },
    ];

    it.each(rows)('kimliksiz: $ad şema ve dinleyici formülüyle birebir aynı', ({ girdi }) => {
        expect(priceUniqueCode(girdi)).toBe(legacyPrice(girdi));
        expect(priceUniqueCode(girdi)).toBe(legacyListenerPrice(girdi));
        expect(priceUniqueCode({ ...girdi, settingsId: undefined })).toBe(legacyPrice(girdi));
        expect(priceUniqueCode({ ...girdi, settingsId: '' })).toBe(legacyPrice(girdi));
    });

    it.each(rows)('kimlikli: $ad farklıdır ve kimlik SON alandır', ({ girdi }) => {
        const eski = legacyPrice(girdi);
        const yeni = priceUniqueCode({ ...girdi, settingsId: S });
        expect(yeni).not.toBe(eski);
        expect(yeni).toBe(`${eski}-${S}`);
        expect(yeni.startsWith(S)).toBe(false);
    });

    it('aynı ürün iki mağazada iki ayrı anahtar alır, birincil (kimliksiz) üçüncüdür', () => {
        const g = { user: U, product: P, integrationName: 'amazon' };
        const a = priceUniqueCode({ ...g, settingsId: 'mağaza-a' });
        const b = priceUniqueCode({ ...g, settingsId: 'mağaza-b' });
        const birincil = priceUniqueCode(g);
        expect(new Set([a, b, birincil]).size).toBe(3);
    });
});

// UC-5095 (INC-5082 B1): kimlik nesne / ObjectId / populate edilmiş kayıt olarak gelirse anahtara
// `[object Object]` yazılmamalı; çıktı düz dize kimlikle BİREBİR aynı olmalı (getRefDataId).
describe('settingsId farklı biçimlerde (UC-5095, B1)', () => {
    const girdiMap = { user: U, integrationName: 'amazon', product: P };
    const girdiPrice = { user: U, product: P, integrationName: 'amazon' };

    const biçimler: Array<{ ad: string; deger: any }> = [
        { ad: 'nesne { _id: dize }', deger: { _id: S } },
        { ad: 'nesne { _id: ObjectId }', deger: { _id: new ObjectId(S) } },
        { ad: 'ObjectId', deger: new ObjectId(S) },
        { ad: 'populate edilmiş kayıt (id + _id + alanlar)', deger: { id: S, _id: new ObjectId(S), alias: 'Amazon DE', isPrimary: false } },
        { ad: 'populate edilmiş kayıt (yalnız _id + alanlar)', deger: { _id: new ObjectId(S), alias: 'Amazon DE' } },
    ];

    it.each(biçimler)('mappingUniqueCode: $ad düz dize kimlikle aynı anahtarı üretir', ({ deger }) => {
        const beklenen = mappingUniqueCode({ ...girdiMap, settingsId: S });
        const sonuc = mappingUniqueCode({ ...girdiMap, settingsId: deger });
        expect(sonuc).not.toContain('[object');
        expect(sonuc).toBe(beklenen);
    });

    it.each(biçimler)('priceUniqueCode: $ad düz dize kimlikle aynı anahtarı üretir', ({ deger }) => {
        const beklenen = priceUniqueCode({ ...girdiPrice, settingsId: S });
        const sonuc = priceUniqueCode({ ...girdiPrice, settingsId: deger });
        expect(sonuc).not.toContain('[object');
        expect(sonuc).toBe(beklenen);
    });

    it('kimliği çözülemeyen nesne sessizce "[object Object]" yazmaz, hata verir', () => {
        expect(() => mappingUniqueCode({ ...girdiMap, settingsId: {} })).toThrow();
    });

    it('kimliksiz biçimler bugünkü gibi: undefined / null / boş dize anahtarı değiştirmez', () => {
        const eski = legacyMapping(girdiMap);
        for (const bos of [undefined, null, '', '  ']) {
            expect(mappingUniqueCode({ ...girdiMap, settingsId: bos })).toBe(eski);
        }
    });
});

// UC-5095 (INC-5082 B2): boş dize combination. Eski şema formülü atlamaz (`u-p--amazon`), dinleyici ise atlar.
// Yardımcı ŞEMAYI izler (alan sırası ve boş-dize davranışı aynı); dinleyiciye geçiş bu satırı bilerek görmeli.
describe('priceUniqueCode boş dize combination (UC-5095, B2)', () => {
    const girdi = { user: U, product: P, combination: '', integrationName: 'amazon' };

    it('kimliksiz: şema formülüyle birebir aynı (boş combination atlanmaz)', () => {
        expect(priceUniqueCode(girdi)).toBe(legacyPrice(girdi));
        expect(priceUniqueCode(girdi)).toBe(`${U}-${P}--amazon`);
    });

    it('kimliksiz: dinleyici formülünden FARKLIDIR (bilinen, eskiden var olan ayrım)', () => {
        expect(priceUniqueCode(girdi)).not.toBe(legacyListenerPrice(girdi));
    });

    it('kimlikli: şema anahtarının sonuna eklenir, alan sırası korunur', () => {
        expect(priceUniqueCode({ ...girdi, settingsId: S })).toBe(`${U}-${P}--amazon-${S}`);
    });

    it('alan sırası: combination ile integrationName yer değiştirirse anahtar değişir', () => {
        const yerDegisik = createUniqueCode({ user: U, product: P, integrationName: 'amazon', combination: '' });
        expect(priceUniqueCode(girdi)).not.toBe(yerDegisik);
    });
});
