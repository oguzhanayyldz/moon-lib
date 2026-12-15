export interface BaseApiClientConfig {
    rateLimiter: ApiRateLimitConfig;
    queue: QueueConfig;
    circuitBreaker: CircuitBreakerConfig;
    timeout: number;
    userId?: string;
    /** UC-4791: bağlantı kimliği; istek günlüğüne yazılır. Yoksa günlük kaydı bugünkü şekilde kalır. */
    settingsId?: string;
    baseURL?: string;
    retries?: ApiRetryConfig;
    responseProcessing?: ResponseProcessingConfig;
    authFailureTracking?: AuthFailureTrackingConfig;
}
/**
 * 401/403 auth hatalarinin ardisik olarak sayilmasi icin config (issue #521, #566).
 * userId + integrationId + operationType kombinasyonuna gore Redis'te counter tutulur.
 */
export interface AuthFailureTrackingConfig {
    userId: string;
    integrationId: string;
    integrationName: string;
    /** UC-4791: bağlantı kimliği; verilirse sayaçlar o bağlantıya özel tutulur, verilmezse bugünkü anahtarlar. */
    settingsId?: string;
    threshold?: number;
    /**
     * Akilli pasiflestirme esigi (issue #566): Entegrasyonu pasife cekmek icin
     * KAC FARKLI operasyon turunun kendi auth esigini asmasi gerektigi.
     * Tek bir bozuk endpoint (orn. FETCH_INVOICES) tum entegrasyonu durdurmasin diye;
     * gercek credential-geneli sorunlarda (>=N farkli operasyon basarisiz) pasife cekilir.
     * Varsayilan: 2
     *
     * NOT: SADECE TEK bir operasyon turu calistiran entegrasyonlarda (orn. yalnizca FETCH_ORDERS
     * yapan bir client) distinct sayisi asla 2'ye ulasmaz; credential tamamen gecersiz olsa bile
     * pasiflestirme tetiklenmez. Bu tip entegrasyonlar icin bu degeri ACIKCA 1 gecin.
     */
    deactivationOperationThreshold?: number;
}
export interface ResponseProcessingConfig {
    enableGraphQLProcessing?: boolean;
    autoExtractData?: boolean;
    preserveRawResponse?: boolean;
    customProcessors?: ResponseProcessor[];
}
export interface ResponseProcessor {
    name: string;
    condition: (response: any, config: any) => boolean;
    process: (response: any, config: any) => any;
}
export interface ApiRateLimitConfig {
    points: number;
    duration: number;
    blockDuration?: number;
    /**
     * Servis-grubu bazli limitler (issue #604).
     *
     * Bazi pazaryerleri limitleri tekil endpoint yerine servis GRUBU bazinda uygular:
     * ayni gruptaki tum endpoint'ler ortak kotayi tuketir. Ornek (Trendyol, 14 Eylul 2026):
     * "Product Integration Write" grubu 200 req/min ise; urun aktarma + guncelleme + silme
     * ayni dakika icinde TOPLAM 200 istek yapabilir.
     *
     * Anahtar = grup adi, deger = o grubun limiti. Verilmezse tum istekler tek ortak
     * limiter'i (points/duration) kullanir — mevcut davranis korunur.
     *
     * Bir istegin hangi gruba dustugunu alt sinif `resolveRateLimitGroup()` metodunu
     * override ederek belirler; cozumlenen grup burada tanimli degilse ortak limiter kullanilir.
     */
    groups?: Record<string, ApiRateLimitGroupConfig>;
}
/**
 * Tek bir servis grubunun rate limit tanimi (issue #604).
 * Her grup kendi bagimsiz sayacini tutar.
 */
export interface ApiRateLimitGroupConfig {
    points: number;
    duration: number;
    blockDuration?: number;
}
export interface QueueConfig {
    concurrency: number;
    intervalCap: number;
    interval: number;
    timeout?: number;
    carryoverConcurrencyCount?: boolean;
}
export interface CircuitBreakerConfig {
    failureThreshold: number;
    resetTimeout: number;
    monitoringPeriod: number;
    expectedErrors: string[];
    fallbackEnabled: boolean;
    halfOpenMaxCalls?: number;
}
export interface ApiRetryConfig {
    maxRetries: number;
    initialDelay: number;
    maxDelay: number;
    backoffFactor: number;
    retryableErrors: string[];
}
export declare enum CircuitBreakerState {
    CLOSED = "CLOSED",
    OPEN = "OPEN",
    HALF_OPEN = "HALF_OPEN"
}
export interface CircuitBreakerMetrics {
    state: CircuitBreakerState;
    failures: number;
    successes: number;
    timeouts: number;
    fallbackCalls: number;
    lastFailureTime?: number;
    lastSuccessTime?: number;
}
export interface ApiRequestMetrics {
    totalRequests: number;
    successfulRequests: number;
    failedRequests: number;
    averageResponseTime: number;
    lastRequestTime?: number;
}
export declare abstract class BaseApiError extends Error {
    originalError?: any | undefined;
    abstract category: string;
    abstract priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    abstract isRetryable: boolean;
    constructor(message: string, originalError?: any | undefined);
}
export declare class CircuitBreakerOpenError extends BaseApiError {
    category: string;
    priority: 'HIGH';
    isRetryable: boolean;
    constructor(serviceName: string);
}
/**
 * Thrown when a request exceeds the client's queue deadline (`queue.timeout`).
 * The underlying HTTP request and its retry loop are aborted at that moment, so no
 * further attempt is sent after this error reaches the caller. The message is safe
 * to show to users: it carries no URL, payload or raw runtime error text.
 *
 * `code` matches axios' own timeout code so existing error categorizers treat it as a
 * timeout. The message deliberately avoids the word "timeout": command listeners retry
 * whole commands on `message.includes('timeout')`, and this change must not widen that.
 *
 * `isRetryable` only holds for idempotent calls. The server may already have applied the
 * request when it was aborted, so for non-idempotent calls (`skipRetry`) the outcome is
 * unknown and must be reconciled instead of retried.
 */
export declare class ApiRequestTimeoutError extends BaseApiError {
    readonly integrationName: string;
    readonly timeoutMs: number;
    category: string;
    priority: 'MEDIUM';
    isRetryable: boolean;
    code: string;
    constructor(integrationName: string, timeoutMs: number);
}
export declare class RateLimitExceededError extends BaseApiError {
    category: string;
    priority: 'MEDIUM';
    isRetryable: boolean;
    constructor(retryAfter?: number);
}
/**
 * UC-3793: BaseApiClient.handleCustomError'in firlattigi hata `isPermanentError: true` tasirsa KALICI
 * sayilir (yeniden denemek ayni sonucu verir: kimlik, yetki, dogrulama, SOAP Fault). Kalici hata devre
 * kesicinin hata sayacina eklenmez; isaretsiz hata ve gecici hatalar (ag, 5xx, zaman asimi) eskisi gibi sayilir.
 */
export interface PermanentApiError {
    readonly isPermanentError: true;
}
export declare function isPermanentApiError(error: unknown): error is PermanentApiError;
//# sourceMappingURL=api-client.types.d.ts.map