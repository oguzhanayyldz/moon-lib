import { CommonInvoiceExport } from '../invoice-export.interface';
import { CurrencyCode } from '../../types/currency-code';

/**
 * UC-5236 — CommonInvoiceExport.amounts kur alanları (eklemeli, geriye uyumlu).
 * ts-jest tip denetimi yapar: alanlar arayüzde yoksa bu dosya DERLENMEZ (kırmızı).
 */
type Amounts = CommonInvoiceExport['amounts'];

const baseAmounts: Amounts = {
    subtotal: 100,
    taxTotal: 20,
    discountTotal: 0,
    shippingTotal: 0,
    total: 120,
    currency: CurrencyCode.TRY
};

describe('CommonInvoiceExport.amounts kur alanları (UC-5236)', () => {
    it('kur alanları olmadan da geçerli (geriye uyumlu, TRY faturası)', () => {
        const amounts: Amounts = { ...baseAmounts };
        expect(amounts.exchangeRate).toBeUndefined();
        expect(amounts.exchangeRateSource).toBeUndefined();
        expect(amounts.exchangeRateDate).toBeUndefined();
    });

    it('dövizli faturada kur, kaynak ve tarih taşınabilir', () => {
        const date = new Date('2026-12-17T00:00:00.000Z');
        const amounts: Amounts = {
            ...baseAmounts,
            currency: CurrencyCode.USD,
            exchangeRate: 42.1234,
            exchangeRateSource: 'TCMB_FATURA_TARIHI',
            exchangeRateDate: date
        };
        const rate: number | undefined = amounts.exchangeRate;
        const source: string | undefined = amounts.exchangeRateSource;
        const rateDate: Date | undefined = amounts.exchangeRateDate;
        expect(rate).toBe(42.1234);
        expect(source).toBe('TCMB_FATURA_TARIHI');
        expect(rateDate).toBe(date);
    });
});
