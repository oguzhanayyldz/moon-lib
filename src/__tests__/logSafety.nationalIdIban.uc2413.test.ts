import {
    PERSONAL_DATA_MASK,
    redactPersonalData,
    redactPersonalDataPatterns,
    redactPersonalDataText
} from '../utils/logSafety.util';
import { summarizeAuthFailureResponse } from '../utils/authFailureResponseSummary.util';

/**
 * UC-2413 — TC kimlik (sağlaması geçerli 11 hane) ve TR IBAN maskesi kütüphane genelinde:
 * UC-2412 yalnız errorHandler'a bağlamıştı; entegrasyon istek/yanıt günlüğü
 * (`redactPersonalData`), auth hata özeti ve diğer `redactPersonalDataPatterns` kullanıcıları
 * da maskelemeli. Değerler sentetiktir.
 */
const FAKE_TC = '12345678950';
const FAKE_IBAN = 'TR330006100519786457841326';
const FAKE_IBAN_SPACED = 'TR33 0006 1005 1978 6457 8413 26';

describe('UC-2413 TC/IBAN maskesi — kütüphane geneli', () => {
    it('redactPersonalDataPatterns TC kimliği maskeler', () => {
        expect(redactPersonalDataPatterns(`TC ${FAKE_TC} ile kayıt`)).toBe(`TC ${PERSONAL_DATA_MASK} ile kayıt`);
    });

    it('redactPersonalDataPatterns bitişik ve boşluklu IBAN maskeler', () => {
        expect(redactPersonalDataPatterns(`IBAN ${FAKE_IBAN}`)).toBe(`IBAN ${PERSONAL_DATA_MASK}`);
        expect(redactPersonalDataPatterns(`IBAN ${FAKE_IBAN_SPACED}.`)).toBe(`IBAN ${PERSONAL_DATA_MASK}.`);
    });

    it('entegrasyon gövdesi: adsız alan içindeki TC/IBAN JSON değerinde maskelenir', () => {
        const body = { note: `Fatura TC ${FAKE_TC}`, payment: { description: `Havale ${FAKE_IBAN}` } };
        const out = JSON.stringify(redactPersonalData(body));
        expect(out).not.toContain(FAKE_TC);
        expect(out).not.toContain(FAKE_IBAN);
    });

    it('düz metin gövdesi (XML) maskelenir', () => {
        const out = redactPersonalDataText(`<Aciklama>Vergi no ${FAKE_TC}</Aciklama>`);
        expect(out).not.toContain(FAKE_TC);
    });

    it('auth hata özeti gövde parçası maskelenir', () => {
        const summary = summarizeAuthFailureResponse({ status: 401, data: `invalid account ${FAKE_IBAN}` } as any);
        expect(JSON.stringify(summary)).not.toContain(FAKE_IBAN);
    });

    describe('yanlış pozitif yok', () => {
        it.each([
            ['sağlaması geçersiz 11 haneli sipariş no', 'Sipariş 12345678901 iptal'],
            ['10 haneli sipariş no', 'Sipariş 1234567890'],
            ['13 haneli barkod', 'Barkod 8691234567895'],
            ['12 haneli sayı içinde 11 hane', 'Paket 123456789501'],
            ['tarih/tutar', '2026-12-02 tutar 1234.56'],
            ['başka ülke IBAN', 'DE89370400440532013000']
        ])('%s okunur kalır', (_label, text) => {
            expect(redactPersonalDataPatterns(text)).toBe(text);
        });

        it('telefon yine telefon maskesiyle maskelenir (TC sayılmaz, 0 ile başlar)', () => {
            expect(redactPersonalDataPatterns('Tel 05321234567')).toBe(`Tel ${PERSONAL_DATA_MASK}`);
        });
    });
});
