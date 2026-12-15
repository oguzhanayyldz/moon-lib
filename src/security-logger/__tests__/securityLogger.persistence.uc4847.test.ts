/**
 * UC-4847 — Güvenlik olayları gerçekten yazılır, maskelenir ve ≥ 12 ay saklanır.
 *
 * Önce: `SecurityLogger.outputStructuredLog` çıktı satırı yorumdaydı; hiçbir olay hiçbir yere yazılmıyordu.
 * TTL bölümü gerçek mongod (mongodb-memory-server) üzerinde koşar.
 */
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { logger } from '../../services/logger.service';
import { SecurityLogger } from '../SecurityLogger';
import { SecurityEventType } from '../SecurityEventTypes';
import {
    enableSecurityEventPersistence,
    ensureSecurityEventTtlIndex,
    SecurityEventRecord,
    SECURITY_EVENT_COLLECTION,
    SECURITY_EVENT_RETENTION_DAYS,
    SECURITY_EVENT_TTL_INDEX,
    SECURITY_EVENT_TTL_SECONDS,
    setSecurityEventSink
} from '../securityEventStore';

jest.setTimeout(60000);

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJlc2lnbmF0dXJl';

describe('SecurityLogger çıktısı (UC-4847)', () => {
    let records: SecurityEventRecord[];
    let logSpy: jest.SpyInstance;
    let debugSpy: jest.SpyInstance;

    beforeEach(() => {
        records = [];
        setSecurityEventSink(record => {
            records.push(record);
        });
        logSpy = jest.spyOn(logger, 'error').mockImplementation(() => logger);
        debugSpy = jest.spyOn(logger, 'debug').mockImplementation(() => logger);
        process.env.JWT_KEY = 'test-jwt-key';
    });

    afterEach(() => {
        setSecurityEventSink(undefined);
        jest.restoreAllMocks();
    });

    it('olay stdout günlüğüne yapılandırılmış satır olarak yazılır', () => {
        new SecurityLogger('auth').logSecurityEvent(SecurityEventType.AUTHENTICATION_FAILED, 'Login failed', {
            endpoint: '/api/users/signin'
        });

        // AUTHENTICATION_FAILED = HIGH → error düzeyi
        expect(logSpy).toHaveBeenCalledTimes(1);
        const [message, meta] = logSpy.mock.calls[0];
        expect(message).toBe('security_event');
        expect(meta).toEqual(
            expect.objectContaining({ eventType: 'AUTHENTICATION_FAILED', severity: 'HIGH', service: 'auth' })
        );
    });

    it('olay kalıcı yazıcıya bir kez gider', () => {
        new SecurityLogger('auth').logBruteForceAttempt('10.1.2.3', 'u1', 5, true, 900000);

        expect(records).toHaveLength(1);
        expect(records[0]).toEqual(
            expect.objectContaining({ eventType: 'BRUTE_FORCE_BLOCKED', service: 'auth', attemptCount: 5 })
        );
        expect(records[0].occurredAt).toBeInstanceOf(Date);
    });

    it('info() işletim kaydıdır: saklanmaz, yalnız debug düzeyinde yazılır', () => {
        new SecurityLogger('auth').info('Security metrics requested', { ip: '10.1.2.3' });

        expect(records).toHaveLength(0);
        expect(logSpy).not.toHaveBeenCalled();
        expect(debugSpy).toHaveBeenCalledTimes(1);
    });

    it('sır, token ve parola alanları maskelenir; hata yığını yazılmaz', () => {
        const error = new Error(`upstream rejected Bearer ${JWT}`);
        new SecurityLogger('auth').logSecurityEvent(
            SecurityEventType.SECURITY_MIDDLEWARE_ERROR,
            `token check failed for ${JWT}`,
            {
                endpoint: '/api/users/reset?token=abc123secret',
                additionalData: { password: 'Hunter2!', apiKey: 'k-123', refreshToken: 'r-1', plain: 'ok' }
            },
            error
        );

        const [record] = records;
        const serialized = JSON.stringify(record);
        expect(serialized).not.toContain('Hunter2!');
        expect(serialized).not.toContain('k-123');
        expect(serialized).not.toContain('r-1');
        expect(serialized).not.toContain(JWT);
        expect(serialized).not.toContain('abc123secret');
        expect(record.endpoint).toBe('/api/users/reset');
        expect(record.additionalData?.plain).toBe('ok');
        expect(record.error).toEqual({ name: 'Error', message: expect.any(String) });
        expect(record.error).not.toHaveProperty('stack');
        // stdout satırı da aynı maskeli kayıttır
        expect(JSON.stringify(logSpy.mock.calls)).not.toContain('Hunter2!');
    });

    it('kişisel veri maskelenir: IP ve e-posta ham yazılmaz, IP karşılaştırılabilir özete çevrilir', () => {
        const securityLogger = new SecurityLogger('auth');
        securityLogger.logBruteForceAttempt('10.1.2.3', 'ali@example.com', 3, false, undefined, {
            email: 'ali@example.com',
            note: 'ayse@example.com adresinden'
        });
        securityLogger.logRateLimitViolation('10.1.2.3', '/api/x', 11, 10, 1000);

        const serialized = JSON.stringify(records);
        expect(serialized).not.toContain('10.1.2.3');
        expect(serialized).not.toContain('ali@example.com');
        expect(serialized).not.toContain('ayse@example.com');
        expect(records[0].ipHash).toMatch(/^ip:[0-9a-f]{16}$/);
        expect(records[0].ipHash).toBe(records[1].ipHash);
        expect(records[0].message).not.toContain('10.1.2.3');
    });

    it('özet anahtarı yoksa IP özetlenmez, tamamen maskelenir', () => {
        delete process.env.JWT_KEY;
        delete process.env.SECURITY_LOG_HASH_KEY;
        new SecurityLogger('auth').logRateLimitViolation('10.1.2.3', '/api/x', 11, 10, 1000);

        expect(records[0].ipHash).toBe('***PII***');
    });

    it('yazıcı hatası isteği bozmaz', async () => {
        const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => logger);
        setSecurityEventSink(() => Promise.reject(new Error('mongo down')));

        expect(() =>
            new SecurityLogger('auth').logSecurityEvent(SecurityEventType.AUTHORIZATION_FAILED, 'denied')
        ).not.toThrow();
        await new Promise(resolve => setImmediate(resolve));
        expect(warnSpy).toHaveBeenCalledWith('Security event could not be persisted', { error: 'mongo down' });
    });

    it('günlükleyici bozuksa bile çağıranın akışı kırılmaz', () => {
        logSpy.mockImplementation(() => {
            throw new TypeError('logger broken');
        });
        jest.spyOn(logger, 'warn').mockImplementation(() => logger);

        expect(() =>
            new SecurityLogger('auth').logSecurityEvent(SecurityEventType.AUTHENTICATION_FAILED, 'Login failed')
        ).not.toThrow();
    });
});

describe('Güvenlik olayı saklama süresi (UC-4847)', () => {
    it('saklama süresi en az 12 aydır', () => {
        expect(SECURITY_EVENT_RETENTION_DAYS).toBeGreaterThanOrEqual(365);
        expect(SECURITY_EVENT_TTL_SECONDS).toBe(SECURITY_EVENT_RETENTION_DAYS * 86400);
    });

    describe('gerçek mongod', () => {
        let mms: MongoMemoryServer;
        let connection: mongoose.Connection;

        beforeAll(async () => {
            mms = await MongoMemoryServer.create();
            connection = await mongoose.createConnection(mms.getUri('uc4847'), { autoIndex: false }).asPromise();
        });

        afterAll(async () => {
            setSecurityEventSink(undefined);
            await connection?.close();
            await mms?.stop();
        });

        it('TTL indeksi kurulur ve iki kez koşmak güvenlidir', async () => {
            await ensureSecurityEventTtlIndex(connection);
            await ensureSecurityEventTtlIndex(connection);

            const indexes = await connection.db.collection(SECURITY_EVENT_COLLECTION).indexes();
            const ttl = indexes.filter(index => index.name === SECURITY_EVENT_TTL_INDEX);
            expect(ttl).toHaveLength(1);
            expect(ttl[0].key).toEqual({ occurredAt: 1 });
            expect(ttl[0].expireAfterSeconds).toBe(SECURITY_EVENT_TTL_SECONDS);
        });

        it('persistence açıkken olay koleksiyona maskeli yazılır', async () => {
            const log = { info: jest.fn(), warn: jest.fn() };
            await enableSecurityEventPersistence(connection, log);
            jest.spyOn(logger, 'error').mockImplementation(() => logger);

            new SecurityLogger('orders').logSecurityEvent(SecurityEventType.AUTHORIZATION_FAILED, 'Permission denied', {
                userId: 'u-42',
                ipAddress: '10.9.9.9'
            });
            await new Promise(resolve => setTimeout(resolve, 200));

            const stored = await connection.db.collection(SECURITY_EVENT_COLLECTION).find({ service: 'orders' }).toArray();
            expect(stored).toHaveLength(1);
            expect(stored[0]).toEqual(
                expect.objectContaining({ eventType: 'AUTHORIZATION_FAILED', userId: 'u-42', occurredAt: expect.any(Date) })
            );
            expect(JSON.stringify(stored[0])).not.toContain('10.9.9.9');
            expect(log.warn).not.toHaveBeenCalled();
            jest.restoreAllMocks();
        });
    });
});
