/**
 * UC-4847-F1 (B3) — güvenlik olayı yazımı hata fırlatsa bile BruteForceProtection kararı değişmez.
 * Önce: olay çağrıları karar akışının try'ı içindeydi; yutma kalkarsa eşik aşımı `allowed: true` dönerdi.
 */
import { logger } from '../../services/logger.service';
import { BruteForceProtection } from '../BruteForceProtection';

const throwingLogger = {
    logBruteForceAttempt: jest.fn(() => {
        throw new Error('sink down');
    }),
    logSecurityEvent: jest.fn(() => {
        throw new Error('sink down');
    })
};

jest.mock('../../security-logger/SecurityLogger', () => ({
    ...jest.requireActual('../../security-logger/SecurityLogger'),
    getServiceSecurityLogger: () => throwingLogger
}));

const makeRedis = () => {
    let attempts = 0;
    return {
        get: jest.fn().mockResolvedValue(null),
        incr: jest.fn().mockImplementation(async () => ++attempts),
        expire: jest.fn(),
        setEx: jest.fn(),
        del: jest.fn(),
        ttl: jest.fn()
    } as any;
};

describe('BruteForceProtection — olay yazımı hatası kararı bozmaz (UC-4847-F1 B3)', () => {
    beforeEach(() => {
        (['log', 'warn', 'info', 'debug', 'error'] as const).forEach(method =>
            jest.spyOn(logger, method).mockImplementation(() => logger)
        );
    });
    afterEach(() => jest.restoreAllMocks());

    it('eşik aşımında SecurityLogger hata fırlatsa da isBlocked: true / allowed: false döner', async () => {
        const protection = new BruteForceProtection(makeRedis(), { maxAttempts: 2, windowMs: 60_000, blockDurationMs: 60_000 });

        const first = await protection.recordFailedAttempt('10.1.2.3');
        const second = await protection.recordFailedAttempt('10.1.2.3');

        expect(first).toEqual(expect.objectContaining({ allowed: true, isBlocked: false, attemptsRemaining: 1 }));
        expect(second).toEqual(expect.objectContaining({ allowed: false, isBlocked: true, attemptsRemaining: 0 }));
        expect(throwingLogger.logBruteForceAttempt).toHaveBeenCalled();
    });
});
