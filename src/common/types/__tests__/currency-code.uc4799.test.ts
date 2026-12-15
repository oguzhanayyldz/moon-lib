import { CurrencyCode } from '../currency-code';
import { CurrencySymbol } from '../currency-symbol';

/**
 * UC-4799 — Amazon B2: MXN, BRL, PLN, ZAR, EGP, INR, SGD eklendi.
 * Enum'da olmayan kodla gelen Amazon siparişi aktarılmıyordu (UnsupportedAmazonCurrencyError).
 */
describe('CurrencyCode (UC-4799)', () => {
    const NEW_CODES = ['MXN', 'BRL', 'PLN', 'ZAR', 'EGP', 'INR', 'SGD'];

    it.each(NEW_CODES)('%s enum içinde ve sembolü var', (code) => {
        expect((CurrencyCode as Record<string, string>)[code]).toBe(code);
        expect((CurrencySymbol as Record<string, string>)[code]).toEqual(expect.any(String));
    });

    it('mevcut kodlar değişmeden kalır (geriye uyumluluk)', () => {
        expect(Object.values(CurrencyCode)).toEqual(
            expect.arrayContaining(['USD', 'EUR', 'TRY', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'SEK', 'NOK', 'DKK', 'SAR', 'AED', 'CNY'])
        );
    });

    it('enum tam olarak 14 eski + 7 yeni kod taşır', () => {
        expect(Object.values(CurrencyCode)).toHaveLength(21);
    });
});
