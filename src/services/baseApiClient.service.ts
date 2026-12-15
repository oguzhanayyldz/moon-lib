import axios from 'axios';
import http from 'http';
import https from 'https';
// Type definitions for axios compatibility
interface AxiosInstance {
  request<T = any>(config: any): Promise<AxiosResponse<T>>;
  defaults: any;
  interceptors: {
    request: { use: (success: (config: any) => any, error: (error: any) => any) => void };
    response: { use: (success: (response: any) => any, error: (error: any) => any) => void };
  };
}
interface AxiosError extends Error {
  response?: { status: number; statusText?: string; data: any; headers: any };
  config?: any;
  code?: string;
}
interface AxiosRequestConfig {
  method?: string;
  url?: string;
  headers?: Record<string, any>;
  data?: any;
  timeout?: number;
  baseURL?: string;
  params?: any;
}
interface AxiosResponse<T = any> {
  data: T;
  status: number;
  headers: any;
  config: any;
}
type InternalAxiosRequestConfig = AxiosRequestConfig & {
  headers?: Record<string, any>;
};
import { RateLimiterMemory } from 'rate-limiter-flexible';
const PQueue = require('p-queue').default;

import { IApiClient, RequestConfig } from '../common/interfaces/api-client.interface';
import { 
  BaseApiClientConfig, 
  ApiRateLimitConfig, 
  QueueConfig, 
  CircuitBreakerConfig,
  ApiRetryConfig,
  ApiRequestMetrics,
  ApiRequestTimeoutError,
  isPermanentApiError,
  RateLimitExceededError,
  ResponseProcessingConfig 
} from '../common/types/api-client.types';

import { CircuitBreaker } from './circuitBreaker.service';
import { IntegrationRequestLogService } from './integrationRequestLog.service';
import { logger } from './logger.service';
import { ResourceName } from '../common';
import { CircuitBreakerMetrics, CircuitBreakerState } from '../common/types/api-client.types';
import { OperationType } from '../enums/operation-type.enum';
import { AuthFailureTracker } from '../utils/authFailureTracker.util';
import { summarizeAuthFailureResponse } from '../utils/authFailureResponseSummary.util';

export abstract class BaseApiClient implements IApiClient {
  protected httpClient!: any;
  protected rateLimiter!: RateLimiterMemory;
  /**
   * Issue #604: Servis-grubu farkindalikli rate limiting. Grup tanimlanmis entegrasyonlarda
   * (orn. Trendyol'un 14 Eylul 2026 limitleri) her grup kendi bagimsiz sayacini tutar.
   * Bos ise tum istekler ortak `rateLimiter`'i kullanir — grup tanimlanmamis entegrasyonlarin
   * davranisi degismez.
   */
  protected rateLimiterGroups: Map<string, RateLimiterMemory> = new Map();
  protected queue!: any;
  /**
   * Default per-call deadline taken from `queue.timeout` (a longer per-call `timeout`
   * extends it, see resolveDeadlineMs). Enforced by BaseApiClient itself
   * (not by p-queue): p-queue's timeout resolves with `undefined` and leaves the task
   * running, so the HTTP request and its retries kept going after the caller gave up.
   */
  private queueTimeoutMs?: number;
  /**
   * Issue #566: Operasyon-farkindalikli devre kesme. Tek bir CircuitBreaker yerine
   * her operasyon turu (operationType) icin ayri breaker. Bir operasyon ust uste hata
   * verirse SADECE o operasyonun devresi acilir; diger operasyonlar etkilenmez.
   */
  protected circuitBreakers: Map<string, CircuitBreaker> = new Map();
  private circuitBreakerConfig!: CircuitBreakerConfig;
  private circuitBreakerServiceName!: string;
  protected logService?: IntegrationRequestLogService;
  protected tracer: any;
  protected config: BaseApiClientConfig;
  protected metrics: ApiRequestMetrics;
  protected integrationName: ResourceName;

  constructor(
    config: BaseApiClientConfig, 
    serviceName: string, 
    integrationName: ResourceName,
    tracer?: any,
    logService?: IntegrationRequestLogService
  ) {
    this.config = config;
    this.integrationName = integrationName;
    this.logService = logService;
    this.metrics = {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      averageResponseTime: 0
    };

    // Setup dependencies first (HTTP client will be set up later by child classes)
    this.setupRateLimiter(config.rateLimiter);
    this.setupQueue(config.queue);
    this.setupCircuitBreaker(config.circuitBreaker, serviceName);
    this.setupTracing(tracer);
    
    // Note: HTTP client setup is deferred to child classes via reconfigureHttpClient()
  }

  // Abstract methods that must be implemented by concrete classes
  abstract getBaseURL(): string;
  abstract getDefaultHeaders(): Record<string, string>;
  abstract handleRateLimitError(error: AxiosError): Promise<void>;
  abstract shouldRetry(error: AxiosError): boolean;

  // Optional abstract method for custom error handling.
  // SOZLESME: bu bir siniflandirma kancasidir. Firlattigi hata cagirana aynen ulasir;
  // yeni bir hata firlatilirsa orijinal axios hatasi `cause` olarak zincirlenir.
  // Firlatmazsa orijinal hata firlatilir.
  // YAN ETKISIZ OLMALI (UC-3793 B3): kanca ayni ham hata icin istek yolunda bir kez calisir, ancak
  // deadline asiminda (zaman asimi yolu) ikinci kez de calisabilir. Sayac artirma, bildirim gonderme,
  // kayit yazma gibi yan etki icermemeli; yalniz hatayi siniflandirip tipli hata firlatmalidir.
  protected handleCustomError?(error: AxiosError): void;

  // Issue #595: bazi entegrasyonlarda (ornegin Hepsiburada) hiz siniri asimi da 401/403
  // statusu ile doner — bu, gercek kimlik hatasiyla ayni HTTP koduna sahip ama anlami
  // farklidir. Bu opsiyonel kanca true dondururse, ilgili 401/403 authFailureTracker
  // sayacina hic dokunmaz (gercek kimlik hatasi davranisi degismez). Tanimlanmazsa
  // (varsayilan), eski davranis korunur: her 401/403 sayilir.
  protected isRateLimitedAuthError?(error: AxiosError): boolean;

  // UC-1268: bazi entegrasyonlar (ornegin n11) kimlik hatasini 401/403 yerine baska bir
  // HTTP koduyla (n11: 400 + govdede errorCode) doner; yalniz status koduna bakan sayac
  // bunu hic gormez. Bu opsiyonel kanca true dondururse hata, status kodu 401/403 olmasa
  // da kimlik hatasi olarak sayilir ve KESIN sinyal sayilir: hesap geneli bir kimlik hatasi
  // oldugundan tek operasyon turu bile entegrasyonu pasife cekmeye yeter (deactivationOperationThreshold=1).
  // Tanimlanmazsa (varsayilan) davranis degismez: yalniz 401/403 sayilir, esik degismez.
  protected isAuthFailureError?(error: AxiosError): boolean;

  // UC-2275: her GERCEK HTTP denemesinden hemen once cagrilir (yeniden denemeler dahil). Kanca
  // beklerken gecen sure cagrinin deadline'ina sayilir; deadline dolunca `signal` iptal olur ve kanca
  // reddetmelidir. Kanca reddederse istek gonderilmez, hata yeniden denenmeden cagirana ulasir.
  // Ornek: Hepsiburada IP basina dakika kotasini burada sayar; makeRequest'te bir kez saymak
  // 429/5xx yeniden denemelerini kotanin disinda birakiyordu.
  // Tanimlanmazsa (varsayilan) davranis degismez.
  protected beforeRequestAttempt?(requestConfig: RequestConfig, signal?: AbortSignal): Promise<void>;

  // Public API methods
  async get<T>(url: string, config?: RequestConfig): Promise<T> {
    return this.makeRequest<T>({ ...config, method: 'GET', url });
  }

  async post<T>(url: string, data?: any, config?: RequestConfig): Promise<T> {
    return this.makeRequest<T>({ ...config, method: 'POST', url, data });
  }

  async put<T>(url: string, data?: any, config?: RequestConfig): Promise<T> {
    return this.makeRequest<T>({ ...config, method: 'PUT', url, data });
  }

  async delete<T>(url: string, config?: RequestConfig): Promise<T> {
    return this.makeRequest<T>({ ...config, method: 'DELETE', url });
  }

  // GraphQL support method - can be overridden by child classes
  async graphql<T>(query: string, variables?: any, config?: RequestConfig): Promise<T> {
    // Use custom GraphQL endpoint if implemented by child class
    const graphqlEndpoint = this.getGraphQLEndpoint ? this.getGraphQLEndpoint() : '/graphql';
    
    const response = await this.makeRequest<any>({
      ...config,
      method: 'POST',
      url: graphqlEndpoint,
      data: { query, variables }
    });

    // Handle GraphQL-specific response structure and errors
    return this.processGraphQLResponse<T>(response, query);
  }

  // Process GraphQL response - handles both standard HTTP response and GraphQL-specific structure
  protected processGraphQLResponse<T>(response: any, query?: string): T {
    // Null/undefined response check - enhanced safety
    if (response === null || response === undefined) {
      const errorMsg = 'GraphQL API returned null or undefined response';
      logger.error(errorMsg, {
        query: query?.substring(0, 100) + '...',
        integrationName: this.integrationName,
        receivedResponse: response
      });
      throw new Error(errorMsg);
    }

    // Apply response processing pipeline if configured
    const processedResponse = this.applyResponseProcessing(response, { isGraphQL: true, query });

    // Null/undefined after processing check
    if (processedResponse === null || processedResponse === undefined) {
      const errorMsg = 'GraphQL response became null/undefined after processing';
      logger.error(errorMsg, {
        query: query?.substring(0, 100) + '...',
        integrationName: this.integrationName,
        originalResponse: response,
        processedResponse
      });
      throw new Error(errorMsg);
    }

    // Check for GraphQL errors first
    if (processedResponse.errors && Array.isArray(processedResponse.errors)) {
      const errorMessage = processedResponse.errors.map((err: any) => err.message || err).join(', ');
      logger.error('GraphQL Response Errors', {
        errors: processedResponse.errors,
        query: query?.substring(0, 100) + '...',
        integrationName: this.integrationName
      });
      throw new Error(`GraphQL errors: ${errorMessage}`);
    }

    // Handle different GraphQL response structures
    if (typeof processedResponse === 'object') {
      // Standard GraphQL response structure: { data: {...}, errors?: [...] }
      if (processedResponse.data !== undefined) {
        return processedResponse.data as T;
      }

      // Direct response (some GraphQL APIs might return data directly)
      return processedResponse as T;
    }

    // Invalid response type
    const errorMsg = `GraphQL response is not an object: ${typeof processedResponse}`;
    logger.error(errorMsg, {
      query: query?.substring(0, 100) + '...',
      integrationName: this.integrationName,
      responseType: typeof processedResponse,
      response: processedResponse
    });
    throw new Error(errorMsg);
  }

  // Apply response processing pipeline
  protected applyResponseProcessing(response: any, context: { isGraphQL?: boolean; query?: string; url?: string } = {}): any {
    const processingConfig = this.config.responseProcessing;
    
    // If no processing config, return as-is
    if (!processingConfig) {
      return response;
    }

    let processedResponse = response;

    // Apply custom processors if configured
    if (processingConfig.customProcessors) {
      for (const processor of processingConfig.customProcessors) {
        if (processor.condition(processedResponse, context)) {
          logger.debug(`Applying response processor: ${processor.name}`, {
            integrationName: this.integrationName,
            context
          });
          processedResponse = processor.process(processedResponse, context);
        }
      }
    }

    // Auto-extract data if enabled (for nested API responses)
    // Enhanced with null/undefined safety checks to prevent errors when API times out
    if (processingConfig.autoExtractData && processedResponse !== null && processedResponse !== undefined && typeof processedResponse === 'object') {
      // Check for common nested structures
      // Use optional chaining to prevent "Cannot read properties of undefined" errors
      if (processedResponse.data !== undefined && !context.isGraphQL) {
        logger.debug('Auto-extracting data from nested response', {
          integrationName: this.integrationName,
          hasData: !!processedResponse.data
        });
        processedResponse = processedResponse.data;
      }
    }

    return processedResponse;
  }

  // Optional method for child classes to override GraphQL endpoint
  protected getGraphQLEndpoint?(): string;

  // Core request method
  protected async makeRequest<T>(requestConfig: RequestConfig): Promise<T> {
    const startTime = Date.now();
    let logId: string | undefined;

    // Merge default headers with request headers
    const finalConfig: RequestConfig = {
      ...requestConfig,
      headers: {
        ...this.getDefaultHeaders(),
        ...requestConfig.headers
      }
    };

    // Issue #566: Operasyon turu — devre kesme + auth tracking operasyon bazinda yapilir.
    // try/catch'in disinda tanimlanir ki hata yolunda da erisilebilsin.
    const operationType = finalConfig.operationType ?? OperationType.OTHER;

    // Enhanced request logging
    logger.debug('Making API request', {
      method: finalConfig.method?.toUpperCase(),
      url: finalConfig.url,
      hasRateLimit: !finalConfig.skipRateLimit,
      hasCircuitBreaker: !finalConfig.skipCircuitBreaker,
      hasLogRequest: finalConfig.logRequest !== false,
      integrationName: this.integrationName
    });

    // UC-3793: ham hata -> handleCustomError sonucu; ayni ham hata icin kanca bir kez calisir.
    let classified: { raw: unknown; result: unknown } | undefined;
    const classify = (rawError: unknown): unknown => {
      if (!classified || classified.raw !== rawError) {
        classified = { raw: rawError, result: this.classifyCustomError(rawError) };
      }
      return classified.result;
    };

    try {
      // Rate limiting check (unless skipped)
      if (!finalConfig.skipRateLimit) {
        await this.checkRateLimit(finalConfig);
      }

      // Add request to queue and execute with circuit breaker
      // Issue #566: Devre kesme operasyon bazinda — yalnizca ilgili operasyonun breaker'i kullanilir.
      // The abort signal ties the HTTP request and the retry loop to the queue deadline:
      // once the deadline fires, nothing else is sent for this call.
      const abortController = new AbortController();
      const executionConfig = { ...finalConfig, signal: abortController.signal } as RequestConfig;
      const response = await this.queue.add(() =>
        this.runWithDeadline(abortController, this.resolveDeadlineMs(finalConfig), async () => {
          if (!finalConfig.skipCircuitBreaker) {
            // UC-3793: handleCustomError breaker'in DISINDA calisir; kalici siniflandirilan hata devreyi
            // acmasin diye ayni siniflandirma breaker'a yuklemle bildirilir (sonuc onbelleklenir, kanca tek kez calisir).
            return this.getCircuitBreaker(operationType).execute(
              () => this.executeRequest<T>(executionConfig, abortController.signal),
              { isPermanentFailure: (rawError) => isPermanentApiError(classify(rawError)) }
            );
          } else {
            return this.executeRequest<T>(executionConfig, abortController.signal);
          }
        })
      ) as AxiosResponse<T>;

      // Log successful request
      if (finalConfig.logRequest !== false && this.logService) {
        const duration = Date.now() - startTime;
        try {
          logId = await this.logRequest(finalConfig);
          await this.logResponse(logId, {
            responseStatus: response?.status || 0,
            responseHeaders: response?.headers,
            responseBody: response?.data,
            duration
          });
        } catch (logError: any) {
          logger.warn('Failed to log successful request', {
            error: logError.message,
            integrationName: this.integrationName
          });
        }
      }

      // Update metrics
      this.updateMetrics(true, Date.now() - startTime);

      // Auth failure counter'i sifirla (issue #521, #566) — basarili bir cagri YALNIZCA
      // kendi operasyonunun ardisikligini koparir (operation-aware reset).
      if (this.config.authFailureTracking) {
        const { userId, integrationId, settingsId } = this.config.authFailureTracking;
        // UC-4791: kimlik yoksa çağrı bugünkü şekliyle (3 argüman) gider
        const resetPromise = settingsId
          ? AuthFailureTracker.reset(userId, integrationId, operationType, settingsId)
          : AuthFailureTracker.reset(userId, integrationId, operationType);
        resetPromise.catch((err) => {
          logger.warn('BaseApiClient: AuthFailureTracker.reset failed', {
            error: err.message,
            integrationName: this.integrationName
          });
        });
      }

      logger.debug('API request completed successfully', {
        method: finalConfig.method,
        url: finalConfig.url,
        status: response?.status,
        duration: Date.now() - startTime,
        integrationName: this.integrationName
      });

      return response.data;
    } catch (error) {
      const duration = Date.now() - startTime;

      // Log failed request
      if (requestConfig.logRequest !== false && this.logService) {
        try {
          if (!logId) {
            logId = await this.logRequest(requestConfig);
          }

          // Enhanced error parsing - child classes (like ShopifyApiClient) may return structured error objects
          // Default to 500 instead of 0; a deadline abort is logged as a gateway timeout.
          let responseStatus =
            (error as AxiosError).response?.status || (error instanceof ApiRequestTimeoutError ? 504 : 500);
          let responseBody: any = (error as AxiosError).response?.data || (error as Error).message;

          // Try to parse enhanced error objects (JSON-stringified errors from child classes)
          if ((error as Error).message && !((error as AxiosError).response)) {
            try {
              const parsedError = JSON.parse((error as Error).message);

              // Check if this is an enhanced error object with statusCode and message
              if (parsedError && typeof parsedError === 'object' && parsedError.statusCode && parsedError.message) {
                responseStatus = parsedError.statusCode;

                // Build user-friendly error message
                const errorType = parsedError.type ? `[${parsedError.type}] ` : '';
                const errorMessage = parsedError.message;
                const errorDetails = parsedError.details ? ` - ${JSON.stringify(parsedError.details)}` : '';

                responseBody = `${errorType}${errorMessage}${errorDetails}`;

                logger.debug('Enhanced error parsed successfully', {
                  originalStatus: 0,
                  parsedStatus: responseStatus,
                  errorType: parsedError.type,
                  integrationName: this.integrationName
                });
              }
            } catch (parseError) {
              // Not a JSON error or parsing failed - keep original values
              logger.debug('Error message is not enhanced JSON format, using original', {
                integrationName: this.integrationName
              });
            }
          }

          // Rate limit metadata ekle (429 hatası için)
          let metadata: Record<string, any> | undefined;
          if (responseStatus === 429) {
            const headers = (error as AxiosError).response?.headers || {};
            metadata = {
              rateLimitExceeded: true,
              limit: headers['x-ratelimit-limit'],
              remaining: headers['x-ratelimit-remaining'],
              resetTime: headers['x-ratelimit-reset'],
              retryAfter: headers['x-ratelimit-retryafter'] || responseBody?.retryAfter
            };

            logger.warn('Rate limit exceeded, metadata added to log', {
              metadata,
              integrationName: this.integrationName,
              endpoint: requestConfig.url
            });
          }

          await this.logResponse(logId, {
            responseStatus,
            responseHeaders: (error as AxiosError).response?.headers,
            responseBody,
            duration,
            metadata
          });
        } catch (logError: any) {
          logger.warn('Failed to log failed request', {
            error: logError.message,
            integrationName: this.integrationName
          });
        }
      }

      // Update metrics
      this.updateMetrics(false, duration);

      // Auth failure tracking (issue #521, #566) — 401/403 (+ UC-1268: isAuthFailureError kancasinin
      // kesin dedigi hatalar) sayilir, 5xx/network/429 etkilemez.
      // Sayim operasyon bazinda yapilir: tek bozuk operasyon tum entegrasyonu pasife cekmez.
      const errorStatus = (error as AxiosError).response?.status;
      const isAuthStatusCode = errorStatus === 401 || errorStatus === 403;
      const isDefiniteAuthFailure =
        errorStatus !== undefined && this.isAuthFailureError?.(error as AxiosError) === true;
      // Issue #595: entegrasyon isRateLimitedAuthError'i tanimladiysa ve bu hatayi hiz
      // siniri kaynakli olarak isaretlediyse, sayaca dokunma — gercek kimlik hatasi
      // davranisi (asagidaki blok) sadece bu kanca false/undefined dondurdugunde calisir.
      const suspectedRateLimit =
        isAuthStatusCode && this.isRateLimitedAuthError?.(error as AxiosError) === true;
      if (this.config.authFailureTracking && (isAuthStatusCode || isDefiniteAuthFailure) && !suspectedRateLimit) {
        const { userId, integrationId, integrationName, threshold, deactivationOperationThreshold, settingsId } =
          this.config.authFailureTracking;
        const errorMessage = (error as Error).message?.substring(0, 500);
        const trackerContext = {
          userId, integrationId, integrationName, threshold, deactivationOperationThreshold,
          ...(settingsId ? { settingsId } : {})
        };
        // UC-2241: yanit ozeti (durum, Retry-After, X-RateLimit-*, maskeli govde basi) pasiflestirme
        // olayina tasinir; neden kalici saklanir. Kesin sinyal yoksa `definite` hic yazilmaz.
        const responseSummary = summarizeAuthFailureResponse((error as AxiosError).response);
        AuthFailureTracker.increment(trackerContext, errorStatus as number, errorMessage, operationType, {
          ...(isDefiniteAuthFailure ? { definite: true } : {}),
          ...(responseSummary ? { responseSummary } : {})
        }).catch((err) => {
          logger.warn('BaseApiClient: AuthFailureTracker.increment failed', {
            error: err.message,
            integrationName: this.integrationName
          });
        });
      } else if (this.config.authFailureTracking && suspectedRateLimit) {
        logger.warn('BaseApiClient: hiz siniri supheli 401/403 authFailureTracker sayacina dokunmadan geciyor', {
          status: errorStatus,
          operationType,
          integrationName: this.integrationName
        });
      }

      // Handle custom error processing
      // handleCustomError bir SINIFLANDIRMA kancasidir, log kancasi degil: firlattigi tipli
      // hata cagirana ULASMALIDIR. Eskiden burada yutuluyordu; entegrasyonlarin hata
      // taksonomisi (ornegin HepsiJetApiError) olu kalir ve basarisiz her istek sahte bir
      // "Custom error handler failed" warn'i uretirdi.
      const errorToThrow = classify(error);

      logger.error('API request failed', {
        method: requestConfig.method,
        url: requestConfig.url,
        status: (error as AxiosError).response?.status,
        errorMessage: (error as Error).message,
        duration,
        integrationName: this.integrationName
      });

      throw errorToThrow;
    }
  }

  /**
   * handleCustomError siniflandirmasi: kancanin firlattigi hatayi dondurur (orijinal axios hatasi `cause`
   * olarak zincirlenir); kanca yoksa ya da firlatmazsa orijinal hatayi dondurur.
   */
  private classifyCustomError(error: unknown): unknown {
    if (!this.handleCustomError) {
      return error;
    }
    try {
      this.handleCustomError(error as AxiosError);
    } catch (customErrorHandlingError: any) {
      // Kanca orijinal hatayi yeniden firlattiysa zincir yok (kendini cause yapmaz).
      // `cause` ES2022 lib'inde tanimli; bu paketin target'i daha eski oldugu icin
      // tsconfig'e dokunmadan yapisal bir tip uzerinden erisiyoruz.
      const chainable = customErrorHandlingError as { cause?: unknown };
      if (
        customErrorHandlingError !== error &&
        customErrorHandlingError instanceof Error &&
        chainable.cause === undefined
      ) {
        chainable.cause = error;
      }
      return customErrorHandlingError;
    }
    return error;
  }

  /**
   * Deadline for one call: `queue.timeout`, extended to the call's own `timeout` when that
   * is longer (e.g. 60 s product uploads on a client whose queue timeout is 30 s). Without
   * the extension those uploads would be cut at the queue timeout and could never finish.
   *
   * No extra margin is added on purpose. The deadline timer starts before the HTTP request
   * is sent, so it always fires before axios' own `timeout` of the same length: the caller
   * gets ApiRequestTimeoutError, the socket is cut and no retry is sent. A margin would let
   * axios time out first and the retry loop would send the same (possibly non-idempotent)
   * upload again. Consequence: axios' per-attempt timeout never fires while a deadline is
   * set; to retry slow attempts, set the request timeout below the queue timeout.
   */
  private resolveDeadlineMs(requestConfig: RequestConfig): number | undefined {
    const queueTimeoutMs = this.queueTimeoutMs;
    if (!queueTimeoutMs) {
      return undefined;
    }
    const requestTimeoutMs = requestConfig.timeout;
    return requestTimeoutMs && requestTimeoutMs > queueTimeoutMs ? requestTimeoutMs : queueTimeoutMs;
  }

  /**
   * Runs `work` under the call deadline. When the deadline passes, the request is
   * aborted (in-flight HTTP call cancelled, retry loop stopped) and the caller gets an
   * ApiRequestTimeoutError instead of p-queue's silent `undefined`.
   */
  private runWithDeadline<R>(
    abortController: AbortController,
    timeoutMs: number | undefined,
    work: () => Promise<R>
  ): Promise<R> {
    if (!timeoutMs) {
      return work();
    }

    return new Promise<R>((resolve, reject) => {
      const timer = setTimeout(() => {
        abortController.abort();
        reject(new ApiRequestTimeoutError(String(this.integrationName), timeoutMs));
      }, timeoutMs);

      Promise.resolve()
        .then(work)
        .then(
          (value) => {
            clearTimeout(timer);
            resolve(value);
          },
          (error) => {
            clearTimeout(timer);
            reject(error);
          }
        );
    });
  }

  private async executeRequest<T>(requestConfig: RequestConfig, signal?: AbortSignal): Promise<AxiosResponse<T>> {
    let lastError: AxiosError;
    const retryConfig = this.config.retries;
    const maxRetries = requestConfig.skipRetry ? 0 : (retryConfig?.maxRetries || 0);
    let retryCount = 0;

    while (retryCount <= maxRetries) {
      // The caller has already received a timeout error; never send another attempt.
      if (signal?.aborted) {
        throw lastError! ?? new Error('Request aborted before it was sent');
      }

      // UC-2275: deneme basina kanca try DISINDA: reddi bir HTTP hatasi degildir, yeniden denenmez.
      if (this.beforeRequestAttempt) {
        await this.beforeRequestAttempt(requestConfig, signal);
        if (signal?.aborted) {
          throw lastError! ?? new Error('Request aborted before it was sent');
        }
      }

      try {
        const span = this.tracer?.startSpan(`api-request-${requestConfig.method?.toLowerCase()}`);

        if (span) {
          span.setTag('http.method', requestConfig.method);
          span.setTag('http.url', requestConfig.url);
        }

        const response = await this.httpClient.request(requestConfig);

        if (span) {
          if (response?.status) {
            span.setTag('http.status_code', response.status);
          }
          span.finish();
        }

        return response;
      } catch (error) {
        lastError = error as AxiosError;

        // Enhanced error logging with defensive checks
        logger.error('Request execution error', {
          hasResponse: !!lastError.response,
          status: lastError.response?.status,
          statusText: lastError.response?.statusText,
          code: lastError.code,
          message: lastError.message,
          method: requestConfig.method,
          url: requestConfig.url,
          integrationName: this.integrationName,
          retryCount,
          maxRetries
        });

        if (signal?.aborted) {
          throw lastError;
        }

        // Handle rate limit errors specifically
        if (lastError.response?.status === 429) {
          logger.warn('Rate limit detected (429), calling handleRateLimitError', {
            integrationName: this.integrationName,
            retryCount,
            maxRetries: retryConfig?.maxRetries
          });

          try {
            await this.handleRateLimitError(lastError);
          } catch (rateLimitError: any) {
            logger.error('handleRateLimitError failed', {
              error: rateLimitError.message,
              integrationName: this.integrationName
            });
          }
        }

        // Check if this error should be retried
        if (retryCount < maxRetries && this.shouldRetry(lastError)) {
          retryCount++;
          const delay = this.calculateRetryDelay(retryCount, retryConfig);

          logger.info(`Retrying request (attempt ${retryCount}/${retryConfig?.maxRetries}) after ${delay}ms`, {
            method: requestConfig.method,
            url: requestConfig.url,
            error: lastError.message,
            integrationName: this.integrationName
          });

          await this.sleep(delay, signal);
          continue;
        }

        throw lastError;
      }
    }

    throw lastError!;
  }

  /**
   * Issue #604: Bir istegin hangi servis-grubu limitine dahil oldugunu belirler.
   *
   * Varsayilan davranis: grup yok — tum istekler ortak limiter'i kullanir.
   * Servis-grubu limiti uygulayan entegrasyonlar (orn. Trendyol) bu metodu override edip
   * operationType'i `rateLimiter.groups` icindeki bir grup adina esler.
   *
   * @param operationType Istegin operasyon turu
   * @returns Grup adi; undefined donerse ortak limiter kullanilir
   */
  protected resolveRateLimitGroup(_operationType: OperationType | string): string | undefined {
    return undefined;
  }

  /**
   * Istegin tabi oldugu limiter'i dondurur (issue #604).
   * Cozumlenen grup tanimli degilse ortak limiter'a duser.
   */
  private getRateLimiter(operationType: OperationType | string): { limiter: RateLimiterMemory; group?: string } {
    const group = this.resolveRateLimitGroup(operationType);
    if (group) {
      const groupLimiter = this.rateLimiterGroups.get(group);
      if (groupLimiter) {
        return { limiter: groupLimiter, group };
      }
      logger.warn('Resolved rate limit group is not configured, falling back to shared limiter', {
        group,
        operationType: String(operationType),
        integrationName: this.integrationName
      });
    }
    return { limiter: this.rateLimiter };
  }

  private async checkRateLimit(requestConfig: RequestConfig): Promise<void> {
    const operationType = requestConfig.operationType ?? OperationType.OTHER;
    const { limiter, group } = this.getRateLimiter(operationType);

    try {
      const userId = this.config.userId || 'default';
      await limiter.consume(userId, 1);
    } catch (rateLimiterResponse: any) {
      const msBeforeNext = rateLimiterResponse.msBeforeNext || 5000;

      logger.warn('Rate limit exceeded, waiting before retry', {
        userId: this.config.userId,
        waitTime: msBeforeNext,
        url: requestConfig.url,
        rateLimitGroup: group
      });

      await this.sleep(msBeforeNext);

      // Bekledikten sonra tekrar consume et (pencere açılmış olmalı)
      try {
        const userId = this.config.userId || 'default';
        await limiter.consume(userId, 1);
      } catch {
        // Hala limit aşılıyorsa, isteği yine de gönder — Trendyol tarafı 429 dönerse retry mekanizması devreye girer
        logger.warn('Rate limit still exceeded after wait, proceeding anyway', {
          url: requestConfig.url,
          rateLimitGroup: group
        });
      }
    }
  }

  private calculateRetryDelay(retryCount: number, retryConfig?: ApiRetryConfig): number {
    if (!retryConfig) return 1000;

    const exponentialDelay = retryConfig.initialDelay * Math.pow(retryConfig.backoffFactor, retryCount - 1);
    return Math.min(exponentialDelay, retryConfig.maxDelay);
  }

  private async logRequest(requestConfig: RequestConfig): Promise<string> {
    if (!this.logService) return '';

    // Request body: data varsa data, yoksa params (query string için)
    // GET isteklerinde body boş olur, query params önemli
    const requestBody = requestConfig.data || requestConfig.params
      ? {
          ...(requestConfig.data ? { body: requestConfig.data } : {}),
          ...(requestConfig.params ? { queryParams: requestConfig.params } : {})
        }
      : {};

    return this.logService.logRequest({
      method: requestConfig.method?.toUpperCase() || 'GET',
      endpoint: this.buildFullUrl(requestConfig.url || '', requestConfig.baseURL),
      requestHeaders: { ...this.getDefaultHeaders(), ...requestConfig.headers },
      requestBody,
      userId: this.config.userId || 'unknown',
      ...(this.config.settingsId ? { settingsId: this.config.settingsId } : {}), // UC-4791
      integrationName: this.integrationName,
      operationType: requestConfig.operationType, // İşlem kategorisi
      metadata: requestConfig.logMetadata // UC-2875: istek bazlı işaret (yoksa undefined)
    });
  }

  private async logResponse(logId: string, params: any): Promise<void> {
    if (!this.logService || !logId) return;

    await this.logService.logResponse(logId, params);
  }

  private buildFullUrl(url: string, customBaseURL?: string): string {
    if (url.startsWith('http')) return url;
    const baseURL = customBaseURL || this.getBaseURL();
    const fullUrl = `${baseURL.replace(/\/$/, '')}/${url.replace(/^\//, '')}`;
    logger.debug('Building full URL', {
      baseURL,
      customBaseURL: customBaseURL ? 'provided' : 'default',
      url,
      fullUrl,
      integrationName: this.integrationName
    });
    return fullUrl;
  }

  private updateMetrics(success: boolean, responseTime: number): void {
    this.metrics.totalRequests++;
    this.metrics.lastRequestTime = Date.now();

    if (success) {
      this.metrics.successfulRequests++;
    } else {
      this.metrics.failedRequests++;
    }

    // Update average response time
    const totalSuccessTime = this.metrics.averageResponseTime * (this.metrics.totalRequests - 1);
    this.metrics.averageResponseTime = (totalSuccessTime + responseTime) / this.metrics.totalRequests;
  }

  /** Resolves after `ms`, or immediately when `signal` is aborted. */
  private sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise(resolve => {
      if (signal?.aborted) {
        resolve();
        return;
      }
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  // Setup methods
  private setupHttpClient(config: BaseApiClientConfig): void {
    this.httpClient = axios.create({
      baseURL: this.getBaseURL(),
      timeout: config.timeout,
      headers: this.getDefaultHeaders()
    });
  }

  // Allow child classes to initialize HTTP client after properties are set
  public reconfigureHttpClient(): void {
    if (!this.httpClient) {
      // Initial setup with HTTP Keep-Alive agents for persistent connections
      const httpAgent = new http.Agent({
        keepAlive: true,
        keepAliveMsecs: 300000, // Keep connection alive for 5 minutes (increased from 60s for better performance)
        maxSockets: 50, // Max concurrent connections
        maxFreeSockets: 10, // Max idle connections to keep open
        timeout: 30000 // 30 second connection timeout (prevents long hangs)
      });

      const httpsAgent = new https.Agent({
        keepAlive: true,
        keepAliveMsecs: 300000, // 5 minutes Keep-Alive
        maxSockets: 50,
        maxFreeSockets: 10,
        timeout: 30000, // 30 second connection timeout
        family: 4 // Force IPv4 (prevents IPv6 DNS lookup delays)
      });

      this.httpClient = axios.create({
        baseURL: this.getBaseURL(),
        timeout: this.config.timeout,
        headers: this.getDefaultHeaders(),
        httpAgent: httpAgent,
        httpsAgent: httpsAgent
      });
      this.setupInterceptors();
      
      logger.debug('HTTP client initialized', {
        baseURL: this.httpClient.defaults.baseURL,
        integrationName: this.integrationName
      });
    } else {
      // Reconfiguration
      this.httpClient.defaults.baseURL = this.getBaseURL();
      this.httpClient.defaults.headers.common = {
        ...this.httpClient.defaults.headers.common,
        ...this.getDefaultHeaders()
      };
      
      logger.debug('HTTP client reconfigured', {
        baseURL: this.httpClient.defaults.baseURL,
        integrationName: this.integrationName
      });
    }
  }

  private setupRateLimiter(config: ApiRateLimitConfig): void {
    this.rateLimiter = new RateLimiterMemory({
      points: config.points,
      duration: config.duration,
      blockDuration: config.blockDuration ?? config.duration
    });

    // Issue #604: Servis-grubu limitleri tanimliysa her grup icin ayri sayac kur.
    // Gruplar config'de bilindigi icin eager olusturulur (lazy'ye gerek yok).
    this.rateLimiterGroups.clear();
    for (const [groupName, groupConfig] of Object.entries(config.groups || {})) {
      this.rateLimiterGroups.set(groupName, new RateLimiterMemory({
        points: groupConfig.points,
        duration: groupConfig.duration,
        blockDuration: groupConfig.blockDuration ?? groupConfig.duration
      }));
    }

    if (this.rateLimiterGroups.size > 0) {
      logger.debug('Rate limiter groups configured', {
        groups: Array.from(this.rateLimiterGroups.keys()),
        integrationName: this.integrationName
      });
    }
  }

  private setupQueue(config: QueueConfig): void {
    // `timeout` is intentionally not passed to p-queue; see runWithDeadline.
    this.queueTimeoutMs = config.timeout;
    this.queue = new PQueue({
      concurrency: config.concurrency,
      intervalCap: config.intervalCap,
      interval: config.interval,
      carryoverConcurrencyCount: config.carryoverConcurrencyCount
    });
  }

  private setupCircuitBreaker(config: CircuitBreakerConfig, serviceName: string): void {
    // Issue #566: Per-operation breaker'lar lazy olusturulur; config + serviceName saklanir.
    this.circuitBreakerConfig = config;
    this.circuitBreakerServiceName = serviceName;
    this.circuitBreakers = new Map();
  }

  /**
   * Issue #566: Verilen operasyon turu icin CircuitBreaker'i dondurur, yoksa olusturur (lazy).
   * Her operasyonun kendi devre durumu (CLOSED/OPEN/HALF_OPEN) izole sekilde takip edilir.
   */
  private getCircuitBreaker(operationType: OperationType | string): CircuitBreaker {
    const key = String(operationType || OperationType.OTHER);
    let breaker = this.circuitBreakers.get(key);
    if (!breaker) {
      breaker = new CircuitBreaker(this.circuitBreakerConfig, `${this.circuitBreakerServiceName}:${key}`);
      this.circuitBreakers.set(key, breaker);
    }
    return breaker;
  }

  // setupLogging method artık gerekli değil - constructor'da inject ediliyor

  private setupTracing(tracer?: any): void {
    try {
      this.tracer = tracer;
    } catch (error: any) {
      logger.warn('Failed to initialize tracing', { error: error.message });
    }
  }

  private setupInterceptors(): void {
    // Request interceptor
    this.httpClient.interceptors.request.use(
      (config: InternalAxiosRequestConfig) => {
        logger.debug('HTTP Request', {
          method: config.method?.toUpperCase(),
          url: config.url,
          baseURL: config.baseURL,
          fullURL: config.baseURL ? `${config.baseURL}${config.url}` : config.url,
          headers: {
            'Content-Type': config.headers?.['Content-Type'],
            'X-Shopify-Access-Token': config.headers?.['X-Shopify-Access-Token'] ? '[REDACTED]' : undefined
          }
        });
        return config;
      },
      (error: any) => {
        logger.error('HTTP Request Error', { error: error.message });
        return Promise.reject(error);
      }
    );

    // Response interceptor
    this.httpClient.interceptors.response.use(
      (response: AxiosResponse) => {
        logger.debug('HTTP Response', {
          status: response.status,
          url: response.config.url,
          dataExists: !!response.data
        });
        return response;
      },
      (error: AxiosError) => {
        logger.error('HTTP Response Error', {
          status: error.response?.status,
          url: error.config?.url,
          error: error.message
        });
        return Promise.reject(error);
      }
    );
  }

  // Public utility methods
  getMetrics(): ApiRequestMetrics {
    return { ...this.metrics };
  }

  /**
   * Issue #566: Devre kesme metrikleri.
   *  - operationType verilirse: o operasyonun breaker metrikleri.
   *  - verilmezse: tum operasyon breaker'larinin AGGREGATE metrikleri (geriye uyumlu).
   *    State, herhangi biri OPEN ise OPEN; degilse herhangi biri HALF_OPEN ise HALF_OPEN; aksi halde CLOSED.
   */
  getCircuitBreakerMetrics(operationType?: OperationType | string): CircuitBreakerMetrics {
    if (operationType) {
      const breaker = this.circuitBreakers.get(String(operationType));
      return breaker ? breaker.getMetrics() : BaseApiClient.defaultClosedMetrics();
    }

    const all = Array.from(this.circuitBreakers.values()).map((cb) => cb.getMetrics());
    if (all.length === 0) {
      return BaseApiClient.defaultClosedMetrics();
    }

    const state = all.some((m) => m.state === CircuitBreakerState.OPEN)
      ? CircuitBreakerState.OPEN
      : all.some((m) => m.state === CircuitBreakerState.HALF_OPEN)
        ? CircuitBreakerState.HALF_OPEN
        : CircuitBreakerState.CLOSED;

    return {
      state,
      failures: all.reduce((sum, m) => sum + m.failures, 0),
      successes: all.reduce((sum, m) => sum + m.successes, 0),
      timeouts: all.reduce((sum, m) => sum + m.timeouts, 0),
      fallbackCalls: all.reduce((sum, m) => sum + m.fallbackCalls, 0),
      lastFailureTime: all.reduce<number | undefined>(
        (max, m) => (m.lastFailureTime && (!max || m.lastFailureTime > max) ? m.lastFailureTime : max),
        undefined
      ),
      lastSuccessTime: all.reduce<number | undefined>(
        (max, m) => (m.lastSuccessTime && (!max || m.lastSuccessTime > max) ? m.lastSuccessTime : max),
        undefined
      )
    };
  }

  /**
   * Issue #566: Operasyon bazinda devre kesme metrikleri (tum operasyonlar tek tek).
   */
  getCircuitBreakerMetricsByOperation(): Record<string, CircuitBreakerMetrics> {
    const result: Record<string, CircuitBreakerMetrics> = {};
    for (const [operationType, breaker] of this.circuitBreakers.entries()) {
      result[operationType] = breaker.getMetrics();
    }
    return result;
  }

  /**
   * Issue #566: Devre kesme sifirlama.
   *  - operationType verilirse: yalnizca o operasyonun breaker'i.
   *  - verilmezse: tum operasyon breaker'lari (geriye uyumlu).
   */
  resetCircuitBreaker(operationType?: OperationType | string): void {
    if (operationType) {
      this.circuitBreakers.get(String(operationType))?.reset();
      return;
    }
    for (const breaker of this.circuitBreakers.values()) {
      breaker.reset();
    }
  }

  private static defaultClosedMetrics(): CircuitBreakerMetrics {
    return {
      state: CircuitBreakerState.CLOSED,
      failures: 0,
      successes: 0,
      timeouts: 0,
      fallbackCalls: 0,
      lastFailureTime: undefined,
      lastSuccessTime: undefined
    };
  }
}