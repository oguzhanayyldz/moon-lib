import { BaseApiClient } from '../baseApiClient.service';

/**
 * UC-2078 — config'te `blockDuration: 0` verilen limiter (ortak ve grup) blok UYGULAMAMALI.
 * Eski kod `blockDuration || duration` kullandığı için 0 değeri `duration`a (ör. 60 sn) dönüşüyordu.
 * Tanımsız blockDuration ise geriye uyumlu biçimde `duration`a düşmeye devam etmeli.
 */
class TestApiClient extends BaseApiClient {
    getBaseURL(): string { return 'https://api.test.local'; }
    getDefaultHeaders(): Record<string, string> { return {}; }
    async handleRateLimitError(): Promise<void> { /* noop */ }
    shouldRetry(): boolean { return false; }
}

function config(rateLimiter: any) {
    return {
        rateLimiter,
        queue: { concurrency: 1, intervalCap: 1000, interval: 0 },
        circuitBreaker: {
            failureThreshold: 100, resetTimeout: 60000, monitoringPeriod: 60000,
            expectedErrors: [], fallbackEnabled: false, halfOpenMaxCalls: 1
        },
        timeout: 5000
    } as any;
}

describe('UC-2078 blockDuration 0 korunur', () => {
    it('ortak limiter: blockDuration 0 → blok yok', () => {
        const client = new TestApiClient(config({ points: 5, duration: 60, blockDuration: 0 }), 'svc', 'Trendyol' as any);
        expect((client as any).rateLimiter.blockDuration).toBe(0);
    });

    it('grup limiter: blockDuration 0 → blok yok', () => {
        const client = new TestApiClient(config({
            points: 5, duration: 60,
            groups: { LiveOrderRead: { points: 1, duration: 60, blockDuration: 0 } }
        }), 'svc', 'Trendyol' as any);
        expect((client as any).rateLimiterGroups.get('LiveOrderRead').blockDuration).toBe(0);
    });

    it('tanımsız blockDuration geriye uyumlu: duration kadar bloklanır', () => {
        const client = new TestApiClient(config({
            points: 5, duration: 60,
            groups: { Write: { points: 1, duration: 30 } }
        }), 'svc', 'Trendyol' as any);
        expect((client as any).rateLimiter.blockDuration).toBe(60);
        expect((client as any).rateLimiterGroups.get('Write').blockDuration).toBe(30);
    });
});
