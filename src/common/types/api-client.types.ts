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
  threshold?: number; // Tek operasyonun auth-failure esigi. Varsayilan: 5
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
  enableGraphQLProcessing?: boolean;    // Enable GraphQL-specific response processing
  autoExtractData?: boolean;            // Automatically extract data from nested responses  
  preserveRawResponse?: boolean;        // Keep raw response available
  customProcessors?: ResponseProcessor[]; // Custom response processors
}

export interface ResponseProcessor {
  name: string;
  condition: (response: any, config: any) => boolean;  // When to apply this processor
  process: (response: any, config: any) => any;        // How to process the response
}

export interface ApiRateLimitConfig {
  points: number;        // Number of requests allowed
  duration: number;      // Time window in seconds
  blockDuration?: number; // Block duration in seconds (default: duration)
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
  points: number;         // Grup icinde izin verilen istek sayisi
  duration: number;       // Zaman penceresi (saniye)
  blockDuration?: number; // Blok suresi (saniye, varsayilan: duration)
}

export interface QueueConfig {
  concurrency: number;     // Max concurrent requests
  intervalCap: number;     // Max requests per interval
  interval: number;        // Interval in milliseconds
  timeout?: number;        // Request timeout in milliseconds
  carryoverConcurrencyCount?: boolean;
}

export interface CircuitBreakerConfig {
  failureThreshold: number;     // Number of failures before opening circuit
  resetTimeout: number;         // Time before attempting to close circuit (ms)
  monitoringPeriod: number;     // Time window for monitoring failures (ms)
  expectedErrors: string[];     // Error codes that should trigger circuit breaker
  fallbackEnabled: boolean;     // Whether to enable fallback mechanism
  halfOpenMaxCalls?: number;    // Max calls in half-open state (default: 3)
}

export interface ApiRetryConfig {
  maxRetries: number;          // Maximum number of retry attempts
  initialDelay: number;        // Initial delay in milliseconds
  maxDelay: number;           // Maximum delay in milliseconds
  backoffFactor: number;      // Exponential backoff factor
  retryableErrors: string[];  // HTTP status codes that should be retried
}

export enum CircuitBreakerState {
  CLOSED = 'CLOSED',
  OPEN = 'OPEN',
  HALF_OPEN = 'HALF_OPEN'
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

export abstract class BaseApiError extends Error {
  abstract category: string;
  abstract priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  abstract isRetryable: boolean;
  
  constructor(message: string, public originalError?: any) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class CircuitBreakerOpenError extends BaseApiError {
  category = 'CIRCUIT_BREAKER';
  priority: 'HIGH' = 'HIGH';
  isRetryable = false;
  
  constructor(serviceName: string) {
    super(`Circuit breaker is open for service: ${serviceName}`);
  }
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
export class ApiRequestTimeoutError extends BaseApiError {
  category = 'TIMEOUT';
  priority: 'MEDIUM' = 'MEDIUM';
  isRetryable = true;
  code = 'ECONNABORTED';

  constructor(public readonly integrationName: string, public readonly timeoutMs: number) {
    super(`${integrationName} API request timed out after ${timeoutMs} ms; request aborted`);
    Object.setPrototypeOf(this, ApiRequestTimeoutError.prototype);
  }
}

export class RateLimitExceededError extends BaseApiError {
  category = 'RATE_LIMIT';
  priority: 'MEDIUM' = 'MEDIUM';
  isRetryable = true;
  
  constructor(retryAfter?: number) {
    super(`Rate limit exceeded${retryAfter ? `, retry after ${retryAfter}ms` : ''}`);
  }
}

/**
 * UC-3793: BaseApiClient.handleCustomError'in firlattigi hata `isPermanentError: true` tasirsa KALICI
 * sayilir (yeniden denemek ayni sonucu verir: kimlik, yetki, dogrulama, SOAP Fault). Kalici hata devre
 * kesicinin hata sayacina eklenmez; isaretsiz hata ve gecici hatalar (ag, 5xx, zaman asimi) eskisi gibi sayilir.
 */
export interface PermanentApiError {
  readonly isPermanentError: true;
}

export function isPermanentApiError(error: unknown): error is PermanentApiError {
  return typeof error === 'object' && error !== null && (error as { isPermanentError?: unknown }).isPermanentError === true;
}
