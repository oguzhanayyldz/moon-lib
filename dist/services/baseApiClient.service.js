"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BaseApiClient = void 0;
const axios_1 = __importDefault(require("axios"));
const http_1 = __importDefault(require("http"));
const https_1 = __importDefault(require("https"));
const rate_limiter_flexible_1 = require("rate-limiter-flexible");
const PQueue = require('p-queue').default;
const api_client_types_1 = require("../common/types/api-client.types");
const circuitBreaker_service_1 = require("./circuitBreaker.service");
const logger_service_1 = require("./logger.service");
const api_client_types_2 = require("../common/types/api-client.types");
const operation_type_enum_1 = require("../enums/operation-type.enum");
const authFailureTracker_util_1 = require("../utils/authFailureTracker.util");
const authFailureResponseSummary_util_1 = require("../utils/authFailureResponseSummary.util");
class BaseApiClient {
    constructor(config, serviceName, integrationName, tracer, logService) {
        /**
         * Issue #604: Servis-grubu farkindalikli rate limiting. Grup tanimlanmis entegrasyonlarda
         * (orn. Trendyol'un 14 Eylul 2026 limitleri) her grup kendi bagimsiz sayacini tutar.
         * Bos ise tum istekler ortak `rateLimiter`'i kullanir — grup tanimlanmamis entegrasyonlarin
         * davranisi degismez.
         */
        this.rateLimiterGroups = new Map();
        /**
         * Issue #566: Operasyon-farkindalikli devre kesme. Tek bir CircuitBreaker yerine
         * her operasyon turu (operationType) icin ayri breaker. Bir operasyon ust uste hata
         * verirse SADECE o operasyonun devresi acilir; diger operasyonlar etkilenmez.
         */
        this.circuitBreakers = new Map();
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
    // Public API methods
    get(url, config) {
        return __awaiter(this, void 0, void 0, function* () {
            return this.makeRequest(Object.assign(Object.assign({}, config), { method: 'GET', url }));
        });
    }
    post(url, data, config) {
        return __awaiter(this, void 0, void 0, function* () {
            return this.makeRequest(Object.assign(Object.assign({}, config), { method: 'POST', url, data }));
        });
    }
    put(url, data, config) {
        return __awaiter(this, void 0, void 0, function* () {
            return this.makeRequest(Object.assign(Object.assign({}, config), { method: 'PUT', url, data }));
        });
    }
    delete(url, config) {
        return __awaiter(this, void 0, void 0, function* () {
            return this.makeRequest(Object.assign(Object.assign({}, config), { method: 'DELETE', url }));
        });
    }
    // GraphQL support method - can be overridden by child classes
    graphql(query, variables, config) {
        return __awaiter(this, void 0, void 0, function* () {
            // Use custom GraphQL endpoint if implemented by child class
            const graphqlEndpoint = this.getGraphQLEndpoint ? this.getGraphQLEndpoint() : '/graphql';
            const response = yield this.makeRequest(Object.assign(Object.assign({}, config), { method: 'POST', url: graphqlEndpoint, data: { query, variables } }));
            // Handle GraphQL-specific response structure and errors
            return this.processGraphQLResponse(response, query);
        });
    }
    // Process GraphQL response - handles both standard HTTP response and GraphQL-specific structure
    processGraphQLResponse(response, query) {
        // Null/undefined response check - enhanced safety
        if (response === null || response === undefined) {
            const errorMsg = 'GraphQL API returned null or undefined response';
            logger_service_1.logger.error(errorMsg, {
                query: (query === null || query === void 0 ? void 0 : query.substring(0, 100)) + '...',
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
            logger_service_1.logger.error(errorMsg, {
                query: (query === null || query === void 0 ? void 0 : query.substring(0, 100)) + '...',
                integrationName: this.integrationName,
                originalResponse: response,
                processedResponse
            });
            throw new Error(errorMsg);
        }
        // Check for GraphQL errors first
        if (processedResponse.errors && Array.isArray(processedResponse.errors)) {
            const errorMessage = processedResponse.errors.map((err) => err.message || err).join(', ');
            logger_service_1.logger.error('GraphQL Response Errors', {
                errors: processedResponse.errors,
                query: (query === null || query === void 0 ? void 0 : query.substring(0, 100)) + '...',
                integrationName: this.integrationName
            });
            throw new Error(`GraphQL errors: ${errorMessage}`);
        }
        // Handle different GraphQL response structures
        if (typeof processedResponse === 'object') {
            // Standard GraphQL response structure: { data: {...}, errors?: [...] }
            if (processedResponse.data !== undefined) {
                return processedResponse.data;
            }
            // Direct response (some GraphQL APIs might return data directly)
            return processedResponse;
        }
        // Invalid response type
        const errorMsg = `GraphQL response is not an object: ${typeof processedResponse}`;
        logger_service_1.logger.error(errorMsg, {
            query: (query === null || query === void 0 ? void 0 : query.substring(0, 100)) + '...',
            integrationName: this.integrationName,
            responseType: typeof processedResponse,
            response: processedResponse
        });
        throw new Error(errorMsg);
    }
    // Apply response processing pipeline
    applyResponseProcessing(response, context = {}) {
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
                    logger_service_1.logger.debug(`Applying response processor: ${processor.name}`, {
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
                logger_service_1.logger.debug('Auto-extracting data from nested response', {
                    integrationName: this.integrationName,
                    hasData: !!processedResponse.data
                });
                processedResponse = processedResponse.data;
            }
        }
        return processedResponse;
    }
    // Core request method
    makeRequest(requestConfig) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l;
            const startTime = Date.now();
            let logId;
            // Merge default headers with request headers
            const finalConfig = Object.assign(Object.assign({}, requestConfig), { headers: Object.assign(Object.assign({}, this.getDefaultHeaders()), requestConfig.headers) });
            // Issue #566: Operasyon turu — devre kesme + auth tracking operasyon bazinda yapilir.
            // try/catch'in disinda tanimlanir ki hata yolunda da erisilebilsin.
            const operationType = (_a = finalConfig.operationType) !== null && _a !== void 0 ? _a : operation_type_enum_1.OperationType.OTHER;
            // Enhanced request logging
            logger_service_1.logger.debug('Making API request', {
                method: (_b = finalConfig.method) === null || _b === void 0 ? void 0 : _b.toUpperCase(),
                url: finalConfig.url,
                hasRateLimit: !finalConfig.skipRateLimit,
                hasCircuitBreaker: !finalConfig.skipCircuitBreaker,
                hasLogRequest: finalConfig.logRequest !== false,
                integrationName: this.integrationName
            });
            // UC-3793: ham hata -> handleCustomError sonucu; ayni ham hata icin kanca bir kez calisir.
            let classified;
            const classify = (rawError) => {
                if (!classified || classified.raw !== rawError) {
                    classified = { raw: rawError, result: this.classifyCustomError(rawError) };
                }
                return classified.result;
            };
            try {
                // Rate limiting check (unless skipped)
                if (!finalConfig.skipRateLimit) {
                    yield this.checkRateLimit(finalConfig);
                }
                // Add request to queue and execute with circuit breaker
                // Issue #566: Devre kesme operasyon bazinda — yalnizca ilgili operasyonun breaker'i kullanilir.
                // The abort signal ties the HTTP request and the retry loop to the queue deadline:
                // once the deadline fires, nothing else is sent for this call.
                const abortController = new AbortController();
                const executionConfig = Object.assign(Object.assign({}, finalConfig), { signal: abortController.signal });
                const response = yield this.queue.add(() => this.runWithDeadline(abortController, this.resolveDeadlineMs(finalConfig), () => __awaiter(this, void 0, void 0, function* () {
                    if (!finalConfig.skipCircuitBreaker) {
                        // UC-3793: handleCustomError breaker'in DISINDA calisir; kalici siniflandirilan hata devreyi
                        // acmasin diye ayni siniflandirma breaker'a yuklemle bildirilir (sonuc onbelleklenir, kanca tek kez calisir).
                        return this.getCircuitBreaker(operationType).execute(() => this.executeRequest(executionConfig, abortController.signal), { isPermanentFailure: (rawError) => (0, api_client_types_1.isPermanentApiError)(classify(rawError)) });
                    }
                    else {
                        return this.executeRequest(executionConfig, abortController.signal);
                    }
                })));
                // Log successful request
                if (finalConfig.logRequest !== false && this.logService) {
                    const duration = Date.now() - startTime;
                    try {
                        logId = yield this.logRequest(finalConfig);
                        yield this.logResponse(logId, {
                            responseStatus: (response === null || response === void 0 ? void 0 : response.status) || 0,
                            responseHeaders: response === null || response === void 0 ? void 0 : response.headers,
                            responseBody: response === null || response === void 0 ? void 0 : response.data,
                            duration
                        });
                    }
                    catch (logError) {
                        logger_service_1.logger.warn('Failed to log successful request', {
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
                        ? authFailureTracker_util_1.AuthFailureTracker.reset(userId, integrationId, operationType, settingsId)
                        : authFailureTracker_util_1.AuthFailureTracker.reset(userId, integrationId, operationType);
                    resetPromise.catch((err) => {
                        logger_service_1.logger.warn('BaseApiClient: AuthFailureTracker.reset failed', {
                            error: err.message,
                            integrationName: this.integrationName
                        });
                    });
                }
                logger_service_1.logger.debug('API request completed successfully', {
                    method: finalConfig.method,
                    url: finalConfig.url,
                    status: response === null || response === void 0 ? void 0 : response.status,
                    duration: Date.now() - startTime,
                    integrationName: this.integrationName
                });
                return response.data;
            }
            catch (error) {
                const duration = Date.now() - startTime;
                // Log failed request
                if (requestConfig.logRequest !== false && this.logService) {
                    try {
                        if (!logId) {
                            logId = yield this.logRequest(requestConfig);
                        }
                        // Enhanced error parsing - child classes (like ShopifyApiClient) may return structured error objects
                        // Default to 500 instead of 0; a deadline abort is logged as a gateway timeout.
                        let responseStatus = ((_c = error.response) === null || _c === void 0 ? void 0 : _c.status) || (error instanceof api_client_types_1.ApiRequestTimeoutError ? 504 : 500);
                        let responseBody = ((_d = error.response) === null || _d === void 0 ? void 0 : _d.data) || error.message;
                        // Try to parse enhanced error objects (JSON-stringified errors from child classes)
                        if (error.message && !(error.response)) {
                            try {
                                const parsedError = JSON.parse(error.message);
                                // Check if this is an enhanced error object with statusCode and message
                                if (parsedError && typeof parsedError === 'object' && parsedError.statusCode && parsedError.message) {
                                    responseStatus = parsedError.statusCode;
                                    // Build user-friendly error message
                                    const errorType = parsedError.type ? `[${parsedError.type}] ` : '';
                                    const errorMessage = parsedError.message;
                                    const errorDetails = parsedError.details ? ` - ${JSON.stringify(parsedError.details)}` : '';
                                    responseBody = `${errorType}${errorMessage}${errorDetails}`;
                                    logger_service_1.logger.debug('Enhanced error parsed successfully', {
                                        originalStatus: 0,
                                        parsedStatus: responseStatus,
                                        errorType: parsedError.type,
                                        integrationName: this.integrationName
                                    });
                                }
                            }
                            catch (parseError) {
                                // Not a JSON error or parsing failed - keep original values
                                logger_service_1.logger.debug('Error message is not enhanced JSON format, using original', {
                                    integrationName: this.integrationName
                                });
                            }
                        }
                        // Rate limit metadata ekle (429 hatası için)
                        let metadata;
                        if (responseStatus === 429) {
                            const headers = ((_e = error.response) === null || _e === void 0 ? void 0 : _e.headers) || {};
                            metadata = {
                                rateLimitExceeded: true,
                                limit: headers['x-ratelimit-limit'],
                                remaining: headers['x-ratelimit-remaining'],
                                resetTime: headers['x-ratelimit-reset'],
                                retryAfter: headers['x-ratelimit-retryafter'] || (responseBody === null || responseBody === void 0 ? void 0 : responseBody.retryAfter)
                            };
                            logger_service_1.logger.warn('Rate limit exceeded, metadata added to log', {
                                metadata,
                                integrationName: this.integrationName,
                                endpoint: requestConfig.url
                            });
                        }
                        yield this.logResponse(logId, {
                            responseStatus,
                            responseHeaders: (_f = error.response) === null || _f === void 0 ? void 0 : _f.headers,
                            responseBody,
                            duration,
                            metadata
                        });
                    }
                    catch (logError) {
                        logger_service_1.logger.warn('Failed to log failed request', {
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
                const errorStatus = (_g = error.response) === null || _g === void 0 ? void 0 : _g.status;
                const isAuthStatusCode = errorStatus === 401 || errorStatus === 403;
                const isDefiniteAuthFailure = errorStatus !== undefined && ((_h = this.isAuthFailureError) === null || _h === void 0 ? void 0 : _h.call(this, error)) === true;
                // Issue #595: entegrasyon isRateLimitedAuthError'i tanimladiysa ve bu hatayi hiz
                // siniri kaynakli olarak isaretlediyse, sayaca dokunma — gercek kimlik hatasi
                // davranisi (asagidaki blok) sadece bu kanca false/undefined dondurdugunde calisir.
                const suspectedRateLimit = isAuthStatusCode && ((_j = this.isRateLimitedAuthError) === null || _j === void 0 ? void 0 : _j.call(this, error)) === true;
                if (this.config.authFailureTracking && (isAuthStatusCode || isDefiniteAuthFailure) && !suspectedRateLimit) {
                    const { userId, integrationId, integrationName, threshold, deactivationOperationThreshold, settingsId } = this.config.authFailureTracking;
                    const errorMessage = (_k = error.message) === null || _k === void 0 ? void 0 : _k.substring(0, 500);
                    const trackerContext = Object.assign({ userId, integrationId, integrationName, threshold, deactivationOperationThreshold }, (settingsId ? { settingsId } : {}));
                    // UC-2241: yanit ozeti (durum, Retry-After, X-RateLimit-*, maskeli govde basi) pasiflestirme
                    // olayina tasinir; neden kalici saklanir. Kesin sinyal yoksa `definite` hic yazilmaz.
                    const responseSummary = (0, authFailureResponseSummary_util_1.summarizeAuthFailureResponse)(error.response);
                    authFailureTracker_util_1.AuthFailureTracker.increment(trackerContext, errorStatus, errorMessage, operationType, Object.assign(Object.assign({}, (isDefiniteAuthFailure ? { definite: true } : {})), (responseSummary ? { responseSummary } : {}))).catch((err) => {
                        logger_service_1.logger.warn('BaseApiClient: AuthFailureTracker.increment failed', {
                            error: err.message,
                            integrationName: this.integrationName
                        });
                    });
                }
                else if (this.config.authFailureTracking && suspectedRateLimit) {
                    logger_service_1.logger.warn('BaseApiClient: hiz siniri supheli 401/403 authFailureTracker sayacina dokunmadan geciyor', {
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
                logger_service_1.logger.error('API request failed', {
                    method: requestConfig.method,
                    url: requestConfig.url,
                    status: (_l = error.response) === null || _l === void 0 ? void 0 : _l.status,
                    errorMessage: error.message,
                    duration,
                    integrationName: this.integrationName
                });
                throw errorToThrow;
            }
        });
    }
    /**
     * handleCustomError siniflandirmasi: kancanin firlattigi hatayi dondurur (orijinal axios hatasi `cause`
     * olarak zincirlenir); kanca yoksa ya da firlatmazsa orijinal hatayi dondurur.
     */
    classifyCustomError(error) {
        if (!this.handleCustomError) {
            return error;
        }
        try {
            this.handleCustomError(error);
        }
        catch (customErrorHandlingError) {
            // Kanca orijinal hatayi yeniden firlattiysa zincir yok (kendini cause yapmaz).
            // `cause` ES2022 lib'inde tanimli; bu paketin target'i daha eski oldugu icin
            // tsconfig'e dokunmadan yapisal bir tip uzerinden erisiyoruz.
            const chainable = customErrorHandlingError;
            if (customErrorHandlingError !== error &&
                customErrorHandlingError instanceof Error &&
                chainable.cause === undefined) {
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
    resolveDeadlineMs(requestConfig) {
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
    runWithDeadline(abortController, timeoutMs, work) {
        if (!timeoutMs) {
            return work();
        }
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                abortController.abort();
                reject(new api_client_types_1.ApiRequestTimeoutError(String(this.integrationName), timeoutMs));
            }, timeoutMs);
            Promise.resolve()
                .then(work)
                .then((value) => {
                clearTimeout(timer);
                resolve(value);
            }, (error) => {
                clearTimeout(timer);
                reject(error);
            });
        });
    }
    executeRequest(requestConfig, signal) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a, _b, _c, _d, _e, _f, _g;
            let lastError;
            const retryConfig = this.config.retries;
            const maxRetries = requestConfig.skipRetry ? 0 : ((retryConfig === null || retryConfig === void 0 ? void 0 : retryConfig.maxRetries) || 0);
            let retryCount = 0;
            while (retryCount <= maxRetries) {
                // The caller has already received a timeout error; never send another attempt.
                if (signal === null || signal === void 0 ? void 0 : signal.aborted) {
                    throw (_a = lastError) !== null && _a !== void 0 ? _a : new Error('Request aborted before it was sent');
                }
                // UC-2275: deneme basina kanca try DISINDA: reddi bir HTTP hatasi degildir, yeniden denenmez.
                if (this.beforeRequestAttempt) {
                    yield this.beforeRequestAttempt(requestConfig, signal);
                    if (signal === null || signal === void 0 ? void 0 : signal.aborted) {
                        throw (_b = lastError) !== null && _b !== void 0 ? _b : new Error('Request aborted before it was sent');
                    }
                }
                try {
                    const span = (_c = this.tracer) === null || _c === void 0 ? void 0 : _c.startSpan(`api-request-${(_d = requestConfig.method) === null || _d === void 0 ? void 0 : _d.toLowerCase()}`);
                    if (span) {
                        span.setTag('http.method', requestConfig.method);
                        span.setTag('http.url', requestConfig.url);
                    }
                    const response = yield this.httpClient.request(requestConfig);
                    if (span) {
                        if (response === null || response === void 0 ? void 0 : response.status) {
                            span.setTag('http.status_code', response.status);
                        }
                        span.finish();
                    }
                    return response;
                }
                catch (error) {
                    lastError = error;
                    // Enhanced error logging with defensive checks
                    logger_service_1.logger.error('Request execution error', {
                        hasResponse: !!lastError.response,
                        status: (_e = lastError.response) === null || _e === void 0 ? void 0 : _e.status,
                        statusText: (_f = lastError.response) === null || _f === void 0 ? void 0 : _f.statusText,
                        code: lastError.code,
                        message: lastError.message,
                        method: requestConfig.method,
                        url: requestConfig.url,
                        integrationName: this.integrationName,
                        retryCount,
                        maxRetries
                    });
                    if (signal === null || signal === void 0 ? void 0 : signal.aborted) {
                        throw lastError;
                    }
                    // Handle rate limit errors specifically
                    if (((_g = lastError.response) === null || _g === void 0 ? void 0 : _g.status) === 429) {
                        logger_service_1.logger.warn('Rate limit detected (429), calling handleRateLimitError', {
                            integrationName: this.integrationName,
                            retryCount,
                            maxRetries: retryConfig === null || retryConfig === void 0 ? void 0 : retryConfig.maxRetries
                        });
                        try {
                            yield this.handleRateLimitError(lastError);
                        }
                        catch (rateLimitError) {
                            logger_service_1.logger.error('handleRateLimitError failed', {
                                error: rateLimitError.message,
                                integrationName: this.integrationName
                            });
                        }
                    }
                    // Check if this error should be retried
                    if (retryCount < maxRetries && this.shouldRetry(lastError)) {
                        retryCount++;
                        const delay = this.calculateRetryDelay(retryCount, retryConfig);
                        logger_service_1.logger.info(`Retrying request (attempt ${retryCount}/${retryConfig === null || retryConfig === void 0 ? void 0 : retryConfig.maxRetries}) after ${delay}ms`, {
                            method: requestConfig.method,
                            url: requestConfig.url,
                            error: lastError.message,
                            integrationName: this.integrationName
                        });
                        yield this.sleep(delay, signal);
                        continue;
                    }
                    throw lastError;
                }
            }
            throw lastError;
        });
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
    resolveRateLimitGroup(_operationType) {
        return undefined;
    }
    /**
     * Istegin tabi oldugu limiter'i dondurur (issue #604).
     * Cozumlenen grup tanimli degilse ortak limiter'a duser.
     */
    getRateLimiter(operationType) {
        const group = this.resolveRateLimitGroup(operationType);
        if (group) {
            const groupLimiter = this.rateLimiterGroups.get(group);
            if (groupLimiter) {
                return { limiter: groupLimiter, group };
            }
            logger_service_1.logger.warn('Resolved rate limit group is not configured, falling back to shared limiter', {
                group,
                operationType: String(operationType),
                integrationName: this.integrationName
            });
        }
        return { limiter: this.rateLimiter };
    }
    checkRateLimit(requestConfig) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a;
            const operationType = (_a = requestConfig.operationType) !== null && _a !== void 0 ? _a : operation_type_enum_1.OperationType.OTHER;
            const { limiter, group } = this.getRateLimiter(operationType);
            try {
                const userId = this.config.userId || 'default';
                yield limiter.consume(userId, 1);
            }
            catch (rateLimiterResponse) {
                const msBeforeNext = rateLimiterResponse.msBeforeNext || 5000;
                logger_service_1.logger.warn('Rate limit exceeded, waiting before retry', {
                    userId: this.config.userId,
                    waitTime: msBeforeNext,
                    url: requestConfig.url,
                    rateLimitGroup: group
                });
                yield this.sleep(msBeforeNext);
                // Bekledikten sonra tekrar consume et (pencere açılmış olmalı)
                try {
                    const userId = this.config.userId || 'default';
                    yield limiter.consume(userId, 1);
                }
                catch (_b) {
                    // Hala limit aşılıyorsa, isteği yine de gönder — Trendyol tarafı 429 dönerse retry mekanizması devreye girer
                    logger_service_1.logger.warn('Rate limit still exceeded after wait, proceeding anyway', {
                        url: requestConfig.url,
                        rateLimitGroup: group
                    });
                }
            }
        });
    }
    calculateRetryDelay(retryCount, retryConfig) {
        if (!retryConfig)
            return 1000;
        const exponentialDelay = retryConfig.initialDelay * Math.pow(retryConfig.backoffFactor, retryCount - 1);
        return Math.min(exponentialDelay, retryConfig.maxDelay);
    }
    logRequest(requestConfig) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a;
            if (!this.logService)
                return '';
            // Request body: data varsa data, yoksa params (query string için)
            // GET isteklerinde body boş olur, query params önemli
            const requestBody = requestConfig.data || requestConfig.params
                ? Object.assign(Object.assign({}, (requestConfig.data ? { body: requestConfig.data } : {})), (requestConfig.params ? { queryParams: requestConfig.params } : {})) : {};
            return this.logService.logRequest(Object.assign(Object.assign({ method: ((_a = requestConfig.method) === null || _a === void 0 ? void 0 : _a.toUpperCase()) || 'GET', endpoint: this.buildFullUrl(requestConfig.url || '', requestConfig.baseURL), requestHeaders: Object.assign(Object.assign({}, this.getDefaultHeaders()), requestConfig.headers), requestBody, userId: this.config.userId || 'unknown' }, (this.config.settingsId ? { settingsId: this.config.settingsId } : {})), { integrationName: this.integrationName, operationType: requestConfig.operationType, metadata: requestConfig.logMetadata // UC-2875: istek bazlı işaret (yoksa undefined)
             }));
        });
    }
    logResponse(logId, params) {
        return __awaiter(this, void 0, void 0, function* () {
            if (!this.logService || !logId)
                return;
            yield this.logService.logResponse(logId, params);
        });
    }
    buildFullUrl(url, customBaseURL) {
        if (url.startsWith('http'))
            return url;
        const baseURL = customBaseURL || this.getBaseURL();
        const fullUrl = `${baseURL.replace(/\/$/, '')}/${url.replace(/^\//, '')}`;
        logger_service_1.logger.debug('Building full URL', {
            baseURL,
            customBaseURL: customBaseURL ? 'provided' : 'default',
            url,
            fullUrl,
            integrationName: this.integrationName
        });
        return fullUrl;
    }
    updateMetrics(success, responseTime) {
        this.metrics.totalRequests++;
        this.metrics.lastRequestTime = Date.now();
        if (success) {
            this.metrics.successfulRequests++;
        }
        else {
            this.metrics.failedRequests++;
        }
        // Update average response time
        const totalSuccessTime = this.metrics.averageResponseTime * (this.metrics.totalRequests - 1);
        this.metrics.averageResponseTime = (totalSuccessTime + responseTime) / this.metrics.totalRequests;
    }
    /** Resolves after `ms`, or immediately when `signal` is aborted. */
    sleep(ms, signal) {
        return new Promise(resolve => {
            if (signal === null || signal === void 0 ? void 0 : signal.aborted) {
                resolve();
                return;
            }
            const onAbort = () => {
                clearTimeout(timer);
                resolve();
            };
            const timer = setTimeout(() => {
                signal === null || signal === void 0 ? void 0 : signal.removeEventListener('abort', onAbort);
                resolve();
            }, ms);
            signal === null || signal === void 0 ? void 0 : signal.addEventListener('abort', onAbort, { once: true });
        });
    }
    // Setup methods
    setupHttpClient(config) {
        this.httpClient = axios_1.default.create({
            baseURL: this.getBaseURL(),
            timeout: config.timeout,
            headers: this.getDefaultHeaders()
        });
    }
    // Allow child classes to initialize HTTP client after properties are set
    reconfigureHttpClient() {
        if (!this.httpClient) {
            // Initial setup with HTTP Keep-Alive agents for persistent connections
            const httpAgent = new http_1.default.Agent({
                keepAlive: true,
                keepAliveMsecs: 300000, // Keep connection alive for 5 minutes (increased from 60s for better performance)
                maxSockets: 50, // Max concurrent connections
                maxFreeSockets: 10, // Max idle connections to keep open
                timeout: 30000 // 30 second connection timeout (prevents long hangs)
            });
            const httpsAgent = new https_1.default.Agent({
                keepAlive: true,
                keepAliveMsecs: 300000, // 5 minutes Keep-Alive
                maxSockets: 50,
                maxFreeSockets: 10,
                timeout: 30000, // 30 second connection timeout
                family: 4 // Force IPv4 (prevents IPv6 DNS lookup delays)
            });
            this.httpClient = axios_1.default.create({
                baseURL: this.getBaseURL(),
                timeout: this.config.timeout,
                headers: this.getDefaultHeaders(),
                httpAgent: httpAgent,
                httpsAgent: httpsAgent
            });
            this.setupInterceptors();
            logger_service_1.logger.debug('HTTP client initialized', {
                baseURL: this.httpClient.defaults.baseURL,
                integrationName: this.integrationName
            });
        }
        else {
            // Reconfiguration
            this.httpClient.defaults.baseURL = this.getBaseURL();
            this.httpClient.defaults.headers.common = Object.assign(Object.assign({}, this.httpClient.defaults.headers.common), this.getDefaultHeaders());
            logger_service_1.logger.debug('HTTP client reconfigured', {
                baseURL: this.httpClient.defaults.baseURL,
                integrationName: this.integrationName
            });
        }
    }
    setupRateLimiter(config) {
        var _a, _b;
        this.rateLimiter = new rate_limiter_flexible_1.RateLimiterMemory({
            points: config.points,
            duration: config.duration,
            blockDuration: (_a = config.blockDuration) !== null && _a !== void 0 ? _a : config.duration
        });
        // Issue #604: Servis-grubu limitleri tanimliysa her grup icin ayri sayac kur.
        // Gruplar config'de bilindigi icin eager olusturulur (lazy'ye gerek yok).
        this.rateLimiterGroups.clear();
        for (const [groupName, groupConfig] of Object.entries(config.groups || {})) {
            this.rateLimiterGroups.set(groupName, new rate_limiter_flexible_1.RateLimiterMemory({
                points: groupConfig.points,
                duration: groupConfig.duration,
                blockDuration: (_b = groupConfig.blockDuration) !== null && _b !== void 0 ? _b : groupConfig.duration
            }));
        }
        if (this.rateLimiterGroups.size > 0) {
            logger_service_1.logger.debug('Rate limiter groups configured', {
                groups: Array.from(this.rateLimiterGroups.keys()),
                integrationName: this.integrationName
            });
        }
    }
    setupQueue(config) {
        // `timeout` is intentionally not passed to p-queue; see runWithDeadline.
        this.queueTimeoutMs = config.timeout;
        this.queue = new PQueue({
            concurrency: config.concurrency,
            intervalCap: config.intervalCap,
            interval: config.interval,
            carryoverConcurrencyCount: config.carryoverConcurrencyCount
        });
    }
    setupCircuitBreaker(config, serviceName) {
        // Issue #566: Per-operation breaker'lar lazy olusturulur; config + serviceName saklanir.
        this.circuitBreakerConfig = config;
        this.circuitBreakerServiceName = serviceName;
        this.circuitBreakers = new Map();
    }
    /**
     * Issue #566: Verilen operasyon turu icin CircuitBreaker'i dondurur, yoksa olusturur (lazy).
     * Her operasyonun kendi devre durumu (CLOSED/OPEN/HALF_OPEN) izole sekilde takip edilir.
     */
    getCircuitBreaker(operationType) {
        const key = String(operationType || operation_type_enum_1.OperationType.OTHER);
        let breaker = this.circuitBreakers.get(key);
        if (!breaker) {
            breaker = new circuitBreaker_service_1.CircuitBreaker(this.circuitBreakerConfig, `${this.circuitBreakerServiceName}:${key}`);
            this.circuitBreakers.set(key, breaker);
        }
        return breaker;
    }
    // setupLogging method artık gerekli değil - constructor'da inject ediliyor
    setupTracing(tracer) {
        try {
            this.tracer = tracer;
        }
        catch (error) {
            logger_service_1.logger.warn('Failed to initialize tracing', { error: error.message });
        }
    }
    setupInterceptors() {
        // Request interceptor
        this.httpClient.interceptors.request.use((config) => {
            var _a, _b, _c;
            logger_service_1.logger.debug('HTTP Request', {
                method: (_a = config.method) === null || _a === void 0 ? void 0 : _a.toUpperCase(),
                url: config.url,
                baseURL: config.baseURL,
                fullURL: config.baseURL ? `${config.baseURL}${config.url}` : config.url,
                headers: {
                    'Content-Type': (_b = config.headers) === null || _b === void 0 ? void 0 : _b['Content-Type'],
                    'X-Shopify-Access-Token': ((_c = config.headers) === null || _c === void 0 ? void 0 : _c['X-Shopify-Access-Token']) ? '[REDACTED]' : undefined
                }
            });
            return config;
        }, (error) => {
            logger_service_1.logger.error('HTTP Request Error', { error: error.message });
            return Promise.reject(error);
        });
        // Response interceptor
        this.httpClient.interceptors.response.use((response) => {
            logger_service_1.logger.debug('HTTP Response', {
                status: response.status,
                url: response.config.url,
                dataExists: !!response.data
            });
            return response;
        }, (error) => {
            var _a, _b;
            logger_service_1.logger.error('HTTP Response Error', {
                status: (_a = error.response) === null || _a === void 0 ? void 0 : _a.status,
                url: (_b = error.config) === null || _b === void 0 ? void 0 : _b.url,
                error: error.message
            });
            return Promise.reject(error);
        });
    }
    // Public utility methods
    getMetrics() {
        return Object.assign({}, this.metrics);
    }
    /**
     * Issue #566: Devre kesme metrikleri.
     *  - operationType verilirse: o operasyonun breaker metrikleri.
     *  - verilmezse: tum operasyon breaker'larinin AGGREGATE metrikleri (geriye uyumlu).
     *    State, herhangi biri OPEN ise OPEN; degilse herhangi biri HALF_OPEN ise HALF_OPEN; aksi halde CLOSED.
     */
    getCircuitBreakerMetrics(operationType) {
        if (operationType) {
            const breaker = this.circuitBreakers.get(String(operationType));
            return breaker ? breaker.getMetrics() : BaseApiClient.defaultClosedMetrics();
        }
        const all = Array.from(this.circuitBreakers.values()).map((cb) => cb.getMetrics());
        if (all.length === 0) {
            return BaseApiClient.defaultClosedMetrics();
        }
        const state = all.some((m) => m.state === api_client_types_2.CircuitBreakerState.OPEN)
            ? api_client_types_2.CircuitBreakerState.OPEN
            : all.some((m) => m.state === api_client_types_2.CircuitBreakerState.HALF_OPEN)
                ? api_client_types_2.CircuitBreakerState.HALF_OPEN
                : api_client_types_2.CircuitBreakerState.CLOSED;
        return {
            state,
            failures: all.reduce((sum, m) => sum + m.failures, 0),
            successes: all.reduce((sum, m) => sum + m.successes, 0),
            timeouts: all.reduce((sum, m) => sum + m.timeouts, 0),
            fallbackCalls: all.reduce((sum, m) => sum + m.fallbackCalls, 0),
            lastFailureTime: all.reduce((max, m) => (m.lastFailureTime && (!max || m.lastFailureTime > max) ? m.lastFailureTime : max), undefined),
            lastSuccessTime: all.reduce((max, m) => (m.lastSuccessTime && (!max || m.lastSuccessTime > max) ? m.lastSuccessTime : max), undefined)
        };
    }
    /**
     * Issue #566: Operasyon bazinda devre kesme metrikleri (tum operasyonlar tek tek).
     */
    getCircuitBreakerMetricsByOperation() {
        const result = {};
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
    resetCircuitBreaker(operationType) {
        var _a;
        if (operationType) {
            (_a = this.circuitBreakers.get(String(operationType))) === null || _a === void 0 ? void 0 : _a.reset();
            return;
        }
        for (const breaker of this.circuitBreakers.values()) {
            breaker.reset();
        }
    }
    static defaultClosedMetrics() {
        return {
            state: api_client_types_2.CircuitBreakerState.CLOSED,
            failures: 0,
            successes: 0,
            timeouts: 0,
            fallbackCalls: 0,
            lastFailureTime: undefined,
            lastSuccessTime: undefined
        };
    }
}
exports.BaseApiClient = BaseApiClient;
