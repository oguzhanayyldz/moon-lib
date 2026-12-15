import {
    AMAZON_MARKETPLACES,
    AMAZON_REGION_ENDPOINTS,
    getAmazonEndpoint,
    getAmazonMarketplaceByCountry,
    getAmazonMarketplaceById,
    isKnownAmazonMarketplace,
} from '../common/constants/amazon-marketplaces.constants';
import { CurrencyCode } from '../common/types/currency-code';

describe('Amazon pazar tablosu (UC-4794)', () => {
    it('23 pazar içerir: na 4, eu 16, fe 3', () => {
        expect(AMAZON_MARKETPLACES).toHaveLength(23);
        const count = (region: string) => AMAZON_MARKETPLACES.filter((m) => m.region === region).length;
        expect(count('na')).toBe(4);
        expect(count('eu')).toBe(16);
        expect(count('fe')).toBe(3);
    });

    it('pazar kimlikleri ve ülke kodları tekildir', () => {
        expect(new Set(AMAZON_MARKETPLACES.map((m) => m.marketplaceId)).size).toBe(23);
        expect(new Set(AMAZON_MARKETPLACES.map((m) => m.countryCode)).size).toBe(23);
    });

    it('her satırın para birimi CurrencyCode enum değeridir', () => {
        const allowed = new Set<string>(Object.values(CurrencyCode));
        AMAZON_MARKETPLACES.forEach((m) => expect(allowed.has(m.currency)).toBe(true));
    });

    it('her satır tam ve tutarlıdır', () => {
        AMAZON_MARKETPLACES.forEach((m) => {
            expect(m.marketplaceId).toMatch(/^[A-Z0-9]{9,14}$/);
            expect(m.languages[0]).toBe(m.language);
            expect(m.language).toMatch(/^[a-z]{2}_[A-Z]{2}$/);
            expect(m.sellerCentralHost).toMatch(/^sellercentral(-europe)?\.amazon\./);
            expect(m.timeZone).toMatch(/^[A-Za-z]+\/[A-Za-z_]+$/);
            expect(AMAZON_REGION_ENDPOINTS[m.region]).toBeDefined();
        });
    });

    it('Türkiye satırı önceki sabitlerle birebir aynıdır (kilit)', () => {
        const tr = getAmazonMarketplaceByCountry('TR');
        expect(tr).toEqual({
            marketplaceId: 'A33AVAJ2PDY3EV',
            countryCode: 'TR',
            region: 'eu',
            currency: 'TRY',
            language: 'tr_TR',
            languages: ['tr_TR'],
            sellerCentralHost: 'sellercentral.amazon.com.tr',
            timeZone: 'Europe/Istanbul',
        });
        expect(getAmazonMarketplaceById('A33AVAJ2PDY3EV')).toBe(tr);
    });

    it('bilinmeyen / boş kimlik undefined döner', () => {
        expect(getAmazonMarketplaceById('YOK')).toBeUndefined();
        expect(getAmazonMarketplaceById(undefined)).toBeUndefined();
        expect(isKnownAmazonMarketplace('ATVPDKIKX0DER')).toBe(true);
        expect(isKnownAmazonMarketplace('')).toBe(false);
    });

    it('uç noktalar önceki REGION_ENDPOINTS ile aynıdır', () => {
        expect(getAmazonEndpoint('eu', false)).toBe('https://sellingpartnerapi-eu.amazon.com');
        expect(getAmazonEndpoint('na', true)).toBe('https://sandbox.sellingpartnerapi-na.amazon.com');
        expect(getAmazonEndpoint('fe', false)).toBe('https://sellingpartnerapi-fe.amazon.com');
    });
});
