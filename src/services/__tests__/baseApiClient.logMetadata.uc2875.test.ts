/**
 * UC-2875: istek bazlı IntegrationLog işareti. `RequestConfig.logMetadata` → logService.logRequest({ metadata }).
 * Kullanım: MNG alıcı e-postası boşken gönderici e-postasına düşüldüğünü `recipientEmailFallback: true` ile işaretlemek.
 */
import { BaseApiClient } from '../baseApiClient.service';
import { logger } from '../logger.service';

jest.mock('../../utils/authFailureTracker.util', () => ({
    AuthFailureTracker: { increment: jest.fn().mockResolvedValue(1), reset: jest.fn().mockResolvedValue(undefined) }
}));

class Client extends BaseApiClient {
    getBaseURL(): string { return 'https://api.test.local'; }
    getDefaultHeaders(): Record<string, string> { return {}; }
    async handleRateLimitError(): Promise<void> { /* noop */ }
    shouldRetry(): boolean { return false; }
    setHttpClient(c: any): void { (this as any).httpClient = c; }
}

const makeClient = (logService: any) => {
    const config: any = {
        rateLimiter: { points: 1000, duration: 1 },
        queue: { concurrency: 5, intervalCap: 1000, interval: 0 },
        circuitBreaker: { failureThreshold: 100, resetTimeout: 60000, monitoringPeriod: 60000, expectedErrors: [], fallbackEnabled: false, halfOpenMaxCalls: 1 },
        timeout: 5000,
        retries: { maxRetries: 0, initialDelay: 5, maxDelay: 10, backoffFactor: 1, retryableErrors: [] }
    };
    const c = new Client(config, 'test-service', 'Mng' as any, { startSpan: () => ({ setTag() {}, log() {}, finish() {} }) }, logService);
    c.setHttpClient({ request: jest.fn(async () => ({ status: 200, data: {}, headers: {} })) });
    return c;
};

describe('BaseApiClient logMetadata (UC-2875)', () => {
    beforeEach(() => {
        ['warn', 'error', 'info', 'debug'].forEach((l) => jest.spyOn(logger, l as any).mockImplementation(() => logger));
    });
    afterEach(() => jest.restoreAllMocks());

    it('logMetadata verilirse logRequest metadata olarak alır', async () => {
        const logService: any = { logRequest: jest.fn().mockResolvedValue('log-1'), logResponse: jest.fn().mockResolvedValue(undefined) };
        await makeClient(logService).post('/x', { a: 1 }, { skipRateLimit: true, logMetadata: { recipientEmailFallback: true } } as any);
        expect(logService.logRequest).toHaveBeenCalledTimes(1);
        expect(logService.logRequest.mock.calls[0][0].metadata).toEqual({ recipientEmailFallback: true });
    });

    it('logMetadata yoksa metadata undefined (geriye uyumlu)', async () => {
        const logService: any = { logRequest: jest.fn().mockResolvedValue('log-1'), logResponse: jest.fn().mockResolvedValue(undefined) };
        await makeClient(logService).post('/x', { a: 1 }, { skipRateLimit: true });
        expect(logService.logRequest.mock.calls[0][0].metadata).toBeUndefined();
    });
});
