/**
 * UC-4847 — Gerçek güvenlik olayları (giriş hatası, brute-force engeli, CSRF, NoSQL, yetki reddi,
 * iptal edilmiş oturum) SecurityLogger üzerinden kalıcı yazıcıya ulaşır.
 * Önce: bu noktalar yalnız genel logger'a yazıyordu; SecurityLogger'a hiçbir olay gelmiyordu.
 */
import { Request, Response } from 'express';
import { logger } from '../../services/logger.service';
import { BruteForceProtection } from '../BruteForceProtection';
import { MicroserviceSecurityService, MicroserviceSecurityConfig } from '../MicroserviceSecurityService';
import { requirePermission } from '../../common/middlewares/require-permission';
import { requireFreshSession } from '../../common/middlewares/require-fresh-session';
import { UserRole } from '../../common/types/user-role';
import { SecurityEventRecord, setSecurityEventSink } from '../../security-logger/securityEventStore';

const config = {
    serviceName: 'test-service',
    apiPathRegex: /^\/api\/test\/?/,
    maxFileSize: 1024,
    allowedFileTypes: ['image/png'],
    maxRequestsPerWindow: 100,
    requestWindowMs: 60_000,
    bruteForceMaxAttempts: 5,
    bruteForceBlockDurationMs: 60_000,
    bruteForceWindowMs: 60_000
} as unknown as MicroserviceSecurityConfig;

const mockRes = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() }) as unknown as Response;

describe('Güvenlik olayı bağlantıları (UC-4847)', () => {
    let records: SecurityEventRecord[];

    beforeEach(() => {
        records = [];
        setSecurityEventSink(record => {
            records.push(record);
        });
        (['log', 'warn', 'info', 'debug', 'error'] as const).forEach(method =>
            jest.spyOn(logger, method).mockImplementation(() => logger)
        );
        process.env.JWT_KEY = 'test-jwt-key';
    });

    afterEach(() => {
        setSecurityEventSink(undefined);
        jest.restoreAllMocks();
    });

    it('başarısız giriş AUTHENTICATION_FAILED, eşik aşımı BRUTE_FORCE_BLOCKED yazar', async () => {
        let attempts = 0;
        const redis = {
            exists: jest.fn().mockResolvedValue(0),
            incr: jest.fn().mockImplementation(async () => ++attempts),
            expire: jest.fn(),
            setEx: jest.fn(),
            del: jest.fn(),
            ttl: jest.fn()
        } as any;
        const protection = new BruteForceProtection(redis, { maxAttempts: 2, windowMs: 60_000, blockDurationMs: 60_000 });

        await protection.recordFailedAttempt('10.1.2.3');
        await protection.recordFailedAttempt('10.1.2.3');

        expect(records.map(record => record.eventType)).toEqual(['AUTHENTICATION_FAILED', 'BRUTE_FORCE_BLOCKED']);
        expect(JSON.stringify(records)).not.toContain('10.1.2.3');
        expect(records[0].ipHash).toMatch(/^ip:/);
    });

    it('CSRF token eksik ya da geçersizse olay yazılır, token yazılmaz', () => {
        const service = new MicroserviceSecurityService(config, { on: jest.fn() } as any);
        const middleware = service.getJwtCsrfProtectionMiddleware();

        middleware({ method: 'POST', headers: {}, originalUrl: '/api/x', ip: '10.1.2.3' } as unknown as Request, mockRes(), jest.fn());
        middleware(
            { method: 'POST', headers: { 'x-csrf-token': 'forged-token-value' }, originalUrl: '/api/x', ip: '10.1.2.3' } as unknown as Request,
            mockRes(),
            jest.fn()
        );

        expect(records.map(record => record.eventType)).toEqual(['CSRF_TOKEN_MISSING', 'CSRF_TOKEN_INVALID']);
        expect(records[0].service).toBe('test-service');
        expect(JSON.stringify(records)).not.toContain('forged-token-value');
    });

    it('NoSQL injection girişimi olay yazar', () => {
        const service = new MicroserviceSecurityService(config, { on: jest.fn() } as any);
        const next = jest.fn();

        service.getNoSQLSanitizerMiddleware()(
            { body: { email: { $ne: null }, password: 'Hunter2!' }, params: {}, query: {}, originalUrl: '/api/users/signin' } as unknown as Request,
            mockRes(),
            next
        );

        expect(next).toHaveBeenCalledWith(expect.any(Error));
        expect(records.map(record => record.eventType)).toEqual(['NOSQL_INJECTION_ATTEMPT']);
        expect(JSON.stringify(records)).not.toContain('Hunter2!');
    });

    it('yetki reddi AUTHORIZATION_FAILED yazar', () => {
        requirePermission('orders', 'read')(
            { currentUser: { id: 'u1', role: UserRole.Admin, isSubUserMode: true, permissions: [] }, originalUrl: '/api/orders' } as unknown as Request,
            mockRes(),
            jest.fn()
        );

        expect(records).toHaveLength(1);
        expect(records[0]).toEqual(expect.objectContaining({ eventType: 'AUTHORIZATION_FAILED', userId: 'u1' }));
    });

    it('iptal edilmiş oturumla gelen istek AUTHENTICATION_FAILED yazar', async () => {
        const next = jest.fn();
        await requireFreshSession(async () => ({ sessionsRevokedAt: new Date(Date.now() + 60_000) }))(
            { currentUser: { id: 'u1', role: UserRole.Admin, iat: Math.floor(Date.now() / 1000) - 60 }, originalUrl: '/api/x' } as unknown as Request,
            mockRes(),
            next
        );

        expect(next).toHaveBeenCalledWith(expect.any(Error));
        expect(records).toHaveLength(1);
        expect(records[0]).toEqual(
            expect.objectContaining({ eventType: 'AUTHENTICATION_FAILED', userId: 'u1', securityReason: 'session_revoked' })
        );
    });
});
