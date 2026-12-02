import { Writable } from 'stream';
import winston from 'winston';
import { logger } from '../services/logger.service';
import { maskLogMessageText, PERSONAL_DATA_MASK } from '../utils/logSafety.util';

/**
 * UC-3277 — logger'ın genel mesaj maskesi (`maskLogMessageText`) PII uygulamıyordu: UC-2413 yalnız
 * `redactPersonalDataPatterns`'ı (entegrasyon gövdesi, auth özeti, errorHandler) kapsıyordu. Servislerin
 * kendi `logger.*('…')` mesajlarında TC kimlik ve TR IBAN açık yazılıyordu.
 * Ön analiz: e-postanın yerel kısmı main'de zaten maskeli (userinfo kuralı → `****@alan`); açık olan TC ve
 * IBAN'dı. Kapsam: TC (sağlaması geçerli 11 hane) + TR IBAN. Telefon BİLEREK dışarıda (tutar/SKU yanlış
 * pozitifi, UC-2298 B-2). Değerler sentetiktir.
 */
const FAKE_TC = '12345678950';
const FAKE_IBAN = 'TR330006100519786457841326';
const FAKE_IBAN_SPACED = 'TR33 0006 1005 1978 6457 8413 26';
const FAKE_EMAIL = 'ali.veli+test@example.com.tr';

describe('UC-3277 maskLogMessageText PII deseni', () => {
    it('TC kimliği maskeler', () => {
        expect(maskLogMessageText(`Müşteri TC ${FAKE_TC} kaydedildi`)).toBe(`Müşteri TC ${PERSONAL_DATA_MASK} kaydedildi`);
    });

    it('bitişik ve boşluklu TR IBAN maskeler', () => {
        expect(maskLogMessageText(`IBAN ${FAKE_IBAN}`)).toBe(`IBAN ${PERSONAL_DATA_MASK}`);
        expect(maskLogMessageText(`IBAN ${FAKE_IBAN_SPACED}.`)).toBe(`IBAN ${PERSONAL_DATA_MASK}.`);
    });

    // Koruma testi (main'de zaten yeşil): e-postanın yerel kısmı bağlantı adresi userinfo kuralıyla `****@alan`
    // olur. Biçim bilerek değiştirilmedi (alan adı tanılama için kalır); yerel kısım açık yazılmamalı.
    it('e-postanın yerel kısmı açık yazılmaz', () => {
        const out = maskLogMessageText(`Customer ${FAKE_EMAIL} created`);
        expect(out).not.toContain('ali.veli+test');
        expect(out).toBe('Customer ****@example.com.tr created');
    });

    it('PII olmayan tanılama değerlerine dokunmaz (sağlaması tutmayan 11 hane, sipariş no, telefon, tutar)', () => {
        const text = 'order 12345678901 PO-2024-0001 tel 0532 123 45 67 tutar +1.234,56 sku 5321234567';
        expect(maskLogMessageText(text)).toBe(text);
    });

    it('bağlantı adresi maskesi aynen sürer', () => {
        expect(maskLogMessageText('cache redis://u:FAKE_PASS_UC3277@h:6379/0 down')).toBe('cache redis://u:****@h:6379/0 down');
    });
});

describe('UC-3277 logger satırı', () => {
    const lines: string[] = [];
    const capture = new winston.transports.Stream({
        stream: new Writable({
            write(chunk, _encoding, callback) {
                lines.push(chunk.toString());
                callback();
            }
        })
    });

    beforeAll(() => {
        logger.transports.forEach((transport) => {
            transport.silent = true;
        });
        logger.add(capture);
    });

    afterAll(() => {
        logger.remove(capture);
        logger.transports.forEach((transport) => {
            transport.silent = false;
        });
    });

    it('logger.info mesajındaki TC, IBAN ve e-posta satıra açık yazılmaz', () => {
        lines.length = 0;
        logger.info(`Fatura ${FAKE_EMAIL} TC ${FAKE_TC} IBAN ${FAKE_IBAN}`);
        expect(lines).toHaveLength(1);
        expect(lines[0]).not.toContain('ali.veli+test');
        expect(lines[0]).not.toContain(FAKE_TC);
        expect(lines[0]).not.toContain(FAKE_IBAN);
        expect(lines[0]).toContain(PERSONAL_DATA_MASK);
    });
});
