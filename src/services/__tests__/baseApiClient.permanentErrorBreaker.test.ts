/**
 * UC-3793: handleCustomError ile KALICI siniflandirilan hata devre kesiciyi acmamali.
 *
 * Kusur (bu testlerden once): CircuitBreaker, executeRequest'in firlattigi HAM axios hatasini gorur;
 * handleCustomError breaker'in DISINDA calisir. Yurtici SOAP Fault'u HTTP 500 ile doner ve kalici bir
 * uygulama hatasidir (kimlik, dogrulama), ama her 5xx sayildigi icin 8 ardisik Fault devreyi acti
 * (kaynak: UC-3792 olcumu). Gecici hatalar (5xx/ag/zaman asimi) saymaya DEVAM etmelidir.
 *
 * Sozlesme: handleCustomError'in firlattigi hata `isPermanentError === true` tasirsa sayilmaz.
 * Isaretsiz tipli hata ya da hic kanca yoksa eski davranis (5xx sayilir) korunur.
 */
import { BaseApiClient } from '../baseApiClient.service';
import { CircuitBreaker } from '../circuitBreaker.service';
import { CircuitBreakerState, CircuitBreakerOpenError } from '../../common/types/api-client.types';
import { logger } from '../logger.service';

jest.mock('../../utils/authFailureTracker.util', () => ({
    AuthFailureTracker: {
        increment: jest.fn().mockResolvedValue(1),
        reset: jest.fn().mockResolvedValue(undefined),
    }
}));

const THRESHOLD = 8;

class PermanentTypedError extends Error {
    readonly isPermanentError = true;
    constructor() { super('typed:permanent'); this.name = 'PermanentTypedError'; }
}

class UnmarkedTypedError extends Error {
    constructor() { super('typed:unmarked'); this.name = 'UnmarkedTypedError'; }
}

class TestApiClient extends BaseApiClient {
    public customHandler: ((error: any) => void) | undefined;
    getBaseURL(): string { return 'https://api.test.local'; }
    getDefaultHeaders(): Record<string, string> { return { 'Content-Type': 'application/json' }; }
    async handleRateLimitError(): Promise<void> { /* noop */ }
    shouldRetry(): boolean { return false; }
    setHttpClient(client: any): void { (this as any).httpClient = client; }
    protected handleCustomError(error: any): void {
        if (this.customHandler) { this.customHandler(error); }
    }
}

function makeClient(httpRequest: jest.Mock): TestApiClient {
    const config: any = {
        rateLimiter: { points: 1000, duration: 1 },
        queue: { concurrency: 5, intervalCap: 1000, interval: 0 },
        circuitBreaker: {
            failureThreshold: THRESHOLD,
            resetTimeout: 60000,
            monitoringPeriod: 60000,
            expectedErrors: [],
            fallbackEnabled: false,
            halfOpenMaxCalls: 1
        },
        timeout: 5000
    };
    const client = new TestApiClient(config, 'test-service', 'Trendyol' as any);
    client.setHttpClient({ request: httpRequest });
    return client;
}

const REQ = { skipRateLimit: true, logRequest: false };

function axios500() {
    const err: any = new Error('Request failed with status code 500');
    err.isAxiosError = true;
    err.response = { status: 500, statusText: 'ERR', data: '<fault/>', headers: {} };
    err.config = { url: '/soap', method: 'post' };
    return err;
}

async function fire(client: TestApiClient, times: number): Promise<unknown[]> {
    const caught: unknown[] = [];
    for (let i = 0; i < times; i++) {
        caught.push(await client.get('/soap', REQ).then(() => { throw new Error('basarili olmamaliydi'); }, (e) => e));
    }
    return caught;
}

describe('BaseApiClient — kalici hata devre kesiciyi acmaz (UC-3793)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(logger, 'warn').mockImplementation(() => logger);
        jest.spyOn(logger, 'error').mockImplementation(() => logger);
        jest.spyOn(logger, 'info').mockImplementation(() => logger);
    });
    afterEach(() => jest.restoreAllMocks());

    it('8 KALICI (isaretli) hata sonrasi devre KAPALI kalir ve tipli hata cagirana ulasir', async () => {
        const httpRequest = jest.fn().mockImplementation(async () => { throw axios500(); });
        const client = makeClient(httpRequest);
        client.customHandler = () => { throw new PermanentTypedError(); };

        const caught = await fire(client, THRESHOLD);
        // 9. cagri da HTTP'ye ulasir (devre acik olsaydi CircuitBreakerOpenError olurdu)
        const ninth = await fire(client, 1);

        expect(client.getCircuitBreakerMetrics().state).toBe(CircuitBreakerState.CLOSED);
        expect(caught.every((e) => e instanceof PermanentTypedError)).toBe(true);
        expect(ninth[0]).toBeInstanceOf(PermanentTypedError);
        expect(httpRequest).toHaveBeenCalledTimes(THRESHOLD + 1);
    });

    it('8 GECICI hata (kanca yok / hata isaretsiz) sonrasi devre ACILIR', async () => {
        const httpRequest = jest.fn().mockImplementation(async () => { throw axios500(); });
        const client = makeClient(httpRequest);
        await fire(client, THRESHOLD);
        expect(client.getCircuitBreakerMetrics().state).toBe(CircuitBreakerState.OPEN);
        const [rejected] = await fire(client, 1);
        expect(rejected).toBeInstanceOf(CircuitBreakerOpenError);

        const client2 = makeClient(httpRequest);
        client2.customHandler = () => { throw new UnmarkedTypedError(); };
        await fire(client2, THRESHOLD);
        expect(client2.getCircuitBreakerMetrics().state).toBe(CircuitBreakerState.OPEN);
    });

    it('kanca yalniz bazi hatalari kalici isaretlerse: kalicilar sayilmaz, gecici 5xx sayilir', async () => {
        const httpRequest = jest.fn().mockImplementation(async () => { throw axios500(); });
        const client = makeClient(httpRequest);
        client.customHandler = (e) => { if (e.response.data === '<fault/>') { throw new PermanentTypedError(); } };
        await fire(client, THRESHOLD);
        expect(client.getCircuitBreakerMetrics().state).toBe(CircuitBreakerState.CLOSED);

        // ayni client: kanca artik kalici saymiyor -> gecici hata, devre acilir
        client.customHandler = undefined;
        await fire(client, THRESHOLD);
        expect(client.getCircuitBreakerMetrics().state).toBe(CircuitBreakerState.OPEN);
    });

    it('kanca her hatada tam BIR kez calisir (breaker icinde siniflandirma tekrar cagirmaz)', async () => {
        const httpRequest = jest.fn().mockImplementation(async () => { throw axios500(); });
        const client = makeClient(httpRequest);
        const handler = jest.fn(() => { throw new PermanentTypedError(); });
        client.customHandler = handler;
        await fire(client, 3);
        expect(handler).toHaveBeenCalledTimes(3);
    });

    it('skipCircuitBreaker yolunda da kanca bir kez calisir ve hata ulasir', async () => {
        const httpRequest = jest.fn().mockImplementation(async () => { throw axios500(); });
        const client = makeClient(httpRequest);
        const handler = jest.fn(() => { throw new PermanentTypedError(); });
        client.customHandler = handler;
        const e = await client.get('/soap', { ...REQ, skipCircuitBreaker: true }).catch((x) => x);
        expect(e).toBeInstanceOf(PermanentTypedError);
        expect(handler).toHaveBeenCalledTimes(1);
    });
});

describe('CircuitBreaker.execute — isPermanentFailure yuklemi (UC-3793)', () => {
    const cfg: any = { failureThreshold: 2, resetTimeout: 60000, monitoringPeriod: 1, expectedErrors: [], fallbackEnabled: false };
    const err500 = () => ({ response: { status: 500 } });

    beforeEach(() => { jest.spyOn(logger, 'info').mockImplementation(() => logger); });
    afterEach(() => jest.restoreAllMocks());

    it('yuklem true ise 5xx sayilmaz; yuklem verilmezse eskisi gibi sayilir', async () => {
        const cb = new CircuitBreaker(cfg, 'svc');
        for (let i = 0; i < 5; i++) {
            await expect(cb.execute(() => Promise.reject(err500()), { isPermanentFailure: () => true })).rejects.toBeDefined();
        }
        expect(cb.getCurrentState()).toBe(CircuitBreakerState.CLOSED);
        expect(cb.getMetrics().failures).toBe(0);

        const cb2 = new CircuitBreaker(cfg, 'svc');
        for (let i = 0; i < 2; i++) {
            await expect(cb2.execute(() => Promise.reject(err500()))).rejects.toBeDefined();
        }
        expect(cb2.getCurrentState()).toBe(CircuitBreakerState.OPEN);
    });

    it('kalici hata ardisik GECICI hata sayacini sifirlamaz (ne sayar ne temizler)', async () => {
        const cb = new CircuitBreaker(cfg, 'svc');
        await expect(cb.execute(() => Promise.reject(err500()))).rejects.toBeDefined();
        await expect(cb.execute(() => Promise.reject(err500()), { isPermanentFailure: () => true })).rejects.toBeDefined();
        expect(cb.getMetrics().failures).toBe(1);
        await expect(cb.execute(() => Promise.reject(err500()))).rejects.toBeDefined();
        expect(cb.getCurrentState()).toBe(CircuitBreakerState.OPEN);
    });

    it('B1: HALF_OPEN\'da kalici hata sayilmaz, deneme slotu iade edilir, devre HALF_OPEN kalir', async () => {
        const halfOpenCfg: any = { ...cfg, halfOpenMaxCalls: 1 };
        const cb = new CircuitBreaker(halfOpenCfg, 'svc');
        const realNow = Date.now();
        const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(realNow);
        for (let i = 0; i < 2; i++) {
            await expect(cb.execute(() => Promise.reject(err500()))).rejects.toBeDefined();
        }
        expect(cb.getCurrentState()).toBe(CircuitBreakerState.OPEN);
        expect(cb.getMetrics().failures).toBe(2);

        // resetTimeout doldu: sonraki cagri HALF_OPEN'a gecirir
        nowSpy.mockReturnValue(realNow + 61000);
        const permanent = err500();
        await expect(cb.execute(() => Promise.reject(permanent), { isPermanentFailure: () => true })).rejects.toBe(permanent);

        // devre ne kapandi ne yeniden acildi; sayac degismedi (basari da hata da sayilmadi)
        expect(cb.getCurrentState()).toBe(CircuitBreakerState.HALF_OPEN);
        expect(cb.getMetrics().failures).toBe(2);
        expect(cb.getMetrics().successes).toBe(0);

        // slot iade edildi (halfOpenMaxCalls=1): sonraki cagri CircuitBreakerOpenError ile reddedilmez
        await expect(cb.execute(() => Promise.resolve('ok'))).resolves.toBe('ok');
        expect(cb.getCurrentState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('B2: yuklem (isPermanentFailure) patlarsa hata SAYILIR (devre korumasi zayiflamaz)', async () => {
        const cb = new CircuitBreaker(cfg, 'svc');
        const throwing = () => { throw new Error('yuklem patladi'); };
        for (let i = 0; i < 2; i++) {
            await expect(cb.execute(() => Promise.reject(err500()), { isPermanentFailure: throwing })).rejects.toBeDefined();
        }
        expect(cb.getMetrics().failures).toBe(2);
        expect(cb.getCurrentState()).toBe(CircuitBreakerState.OPEN);
    });
});
