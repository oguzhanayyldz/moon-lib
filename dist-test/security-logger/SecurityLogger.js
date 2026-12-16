"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.woocommerceSecurityLogger = exports.ciceksepetiSecurityLogger = exports.tsoftSecurityLogger = exports.ikasSecurityLogger = exports.idefixSecurityLogger = exports.hepsiburadaSecurityLogger = exports.trendyolSecurityLogger = exports.shopifySecurityLogger = exports.cdnSecurityLogger = exports.integrationSecurityLogger = exports.pricingSecurityLogger = exports.productsSecurityLogger = exports.inventorySecurityLogger = exports.ordersSecurityLogger = exports.catalogSecurityLogger = exports.authSecurityLogger = exports.SecurityLogger = void 0;
exports.createSecurityLogger = createSecurityLogger;
exports.getServiceSecurityLogger = getServiceSecurityLogger;
const SecurityEventTypes_1 = require("./SecurityEventTypes");
const crypto_1 = require("crypto");
const logger_service_1 = require("../services/logger.service");
const logSafety_util_1 = require("../utils/logSafety.util");
const securityEventStore_1 = require("./securityEventStore");
const MAX_USER_AGENT_LENGTH = 256;
const EMAIL_LIKE_PATTERN = /@/;
/**
 * IP, oturum kimliği ve e-posta biçimli kimlikler için karşılaştırılabilir özet anahtarı (UC-4847).
 * Açık SECURITY_LOG_HASH_KEY yoksa her dağıtımda bulunan JWT_KEY'den HMAC ile türetilir (CSRF anahtarı
 * deseni). Hiçbiri yoksa (yerel/test) değer özetlenmez, tamamen maskelenir.
 */
function resolveHashKey() {
    const explicit = process.env.SECURITY_LOG_HASH_KEY;
    if (explicit)
        return explicit;
    const sessionKey = process.env.JWT_KEY;
    return sessionKey ? (0, crypto_1.createHmac)('sha256', sessionKey).update('moon-security-log-v1').digest('hex') : undefined;
}
function hashIdentifier(prefix, value) {
    if (!value)
        return undefined;
    const key = resolveHashKey();
    if (!key)
        return logSafety_util_1.PERSONAL_DATA_MASK;
    return `${prefix}:${(0, crypto_1.createHmac)('sha256', key).update(value).digest('hex').slice(0, 16)}`;
}
function maskText(text) {
    return (0, logSafety_util_1.redactPersonalDataText)((0, logSafety_util_1.redactSensitiveText)((0, logSafety_util_1.maskLogMessageText)(text)));
}
function maskStructured(value) {
    return (0, logSafety_util_1.redactPersonalData)((0, logSafety_util_1.redactSensitiveFields)(value));
}
/**
 * SecurityLogger - Centralized Security Event Logging Service
 *
 * Provides structured logging capabilities for security events across
 * all Moon Project microservices. Replaces console.error usage with
 * proper structured logging that can be aggregated and monitored.
 */
class SecurityLogger {
    constructor(serviceName, metricsCollector) {
        this.serviceName = serviceName;
        this.metricsCollector = metricsCollector;
    }
    /**
     * Log a security event with structured data
     */
    logSecurityEvent(eventType, message, context = {}, error) {
        this.recordEvent(eventType, message, context, error, true);
    }
    /**
     * `retain=false`: işletim kaydı (ör. metrics scrape bilgisi) — saklanmaz, yalnız debug düzeyinde yazılır.
     */
    recordEvent(eventType, message, context, error, retain) {
        const severity = (0, SecurityEventTypes_1.getEventSeverity)(eventType);
        const timestamp = new Date();
        const correlationId = this.generateCorrelationId();
        const metadata = Object.assign({ eventType,
            severity,
            timestamp, serviceName: this.serviceName }, context);
        const logEntry = {
            level: this.mapSeverityToLogLevel(severity),
            message,
            metadata,
            correlationId
        };
        if (error) {
            logEntry.error = {
                name: error.name,
                message: error.message,
                stack: error.stack
            };
        }
        // Output structured log
        this.outputStructuredLog(logEntry, retain);
        // Collect metrics if collector is available
        if (this.metricsCollector) {
            this.collectMetrics(eventType, timestamp);
        }
    }
    /**
     * Log rate limiting violations
     */
    logRateLimitViolation(ipAddress, endpoint, currentCount, maxAllowed, windowMs, additionalContext = {}) {
        this.logSecurityEvent(SecurityEventTypes_1.SecurityEventType.RATE_LIMIT_VIOLATION, `Rate limit exceeded: ${currentCount}/${maxAllowed} requests in ${windowMs}ms`, {
            ipAddress,
            endpoint,
            attemptCount: currentCount,
            additionalData: Object.assign({ maxAllowed,
                windowMs }, additionalContext)
        });
    }
    /**
     * Log CSRF token validation failures
     */
    logCSRFViolation(eventType, requestId, userId, endpoint, additionalContext = {}) {
        this.logSecurityEvent(eventType, `CSRF token validation failed: ${eventType}`, {
            requestId,
            userId,
            endpoint,
            additionalData: additionalContext
        });
    }
    /**
     * Log brute force attempts
     */
    logBruteForceAttempt(ipAddress, userId, attemptCount, isBlocked, blockDuration, additionalContext = {}) {
        const eventType = isBlocked
            ? SecurityEventTypes_1.SecurityEventType.BRUTE_FORCE_BLOCKED
            : SecurityEventTypes_1.SecurityEventType.BRUTE_FORCE_ATTEMPT;
        this.logSecurityEvent(eventType, 
        // IP mesaja yazılmaz (kişisel veri); kayıtta ipHash olarak bulunur
        `Brute force ${isBlocked ? 'blocked' : 'attempt'}: ${attemptCount} attempts`, {
            ipAddress,
            userId,
            attemptCount,
            blockDuration,
            blockedReason: isBlocked ? 'Exceeded maximum attempts' : undefined,
            additionalData: additionalContext
        });
    }
    /**
     * Log input validation failures
     */
    logInputValidationFailure(eventType, endpoint, requestData, validationErrors, additionalContext = {}) {
        this.logSecurityEvent(eventType, `Input validation failed: ${validationErrors.join(', ')}`, {
            endpoint,
            securityReason: 'Input validation failure',
            additionalData: Object.assign({ validationErrors, requestDataSample: this.sanitizeRequestData(requestData) }, additionalContext)
        });
    }
    /**
     * Log security middleware errors
     */
    logSecurityMiddlewareError(middlewareName, error, requestContext = {}) {
        this.logSecurityEvent(SecurityEventTypes_1.SecurityEventType.SECURITY_MIDDLEWARE_ERROR, `Security middleware error in ${middlewareName}: ${error.message}`, {
            additionalData: {
                middlewareName,
                requestContext: this.sanitizeRequestData(requestContext)
            }
        }, error);
    }
    /**
     * Log general security audit events
     */
    logSecurityAudit(message, userId, action, resource, additionalContext = {}) {
        this.logSecurityEvent(SecurityEventTypes_1.SecurityEventType.SECURITY_AUDIT_LOG, message, {
            userId,
            additionalData: Object.assign({ action,
                resource }, additionalContext)
        });
    }
    /**
     * Create a convenience method for replacing console.error calls
     */
    error(message, error, context = {}) {
        this.logSecurityEvent(SecurityEventTypes_1.SecurityEventType.SECURITY_MIDDLEWARE_ERROR, message, {
            additionalData: context
        }, error);
    }
    /**
     * Create a convenience method for warnings
     */
    warn(message, context = {}) {
        this.logSecurityEvent(SecurityEventTypes_1.SecurityEventType.SECURITY_AUDIT_LOG, message, {
            severity: SecurityEventTypes_1.SecurityEventSeverity.MEDIUM,
            additionalData: context
        });
    }
    /**
     * Create a convenience method for info logs
     */
    info(message, context = {}) {
        // UC-4847: servisler bunu her metrics scrape'inde çağırıyor; güvenlik olayı değil, saklanmaz
        this.recordEvent(SecurityEventTypes_1.SecurityEventType.SECURITY_AUDIT_LOG, message, {
            severity: SecurityEventTypes_1.SecurityEventSeverity.LOW,
            additionalData: context
        }, undefined, false);
    }
    // Private helper methods
    mapSeverityToLogLevel(severity) {
        switch (severity) {
            case SecurityEventTypes_1.SecurityEventSeverity.CRITICAL:
            case SecurityEventTypes_1.SecurityEventSeverity.HIGH:
                return 'error';
            case SecurityEventTypes_1.SecurityEventSeverity.MEDIUM:
                return 'warn';
            case SecurityEventTypes_1.SecurityEventSeverity.LOW:
            default:
                return 'info';
        }
    }
    /**
     * UC-4847: olayı maskeli kayda çevirir, stdout'a yazar ve (açıksa) kalıcı saklamaya gönderir.
     * Önceden çıktı satırı yorumdaydı ve hiçbir olay hiçbir yere yazılmıyordu.
     */
    outputStructuredLog(logEntry, retain) {
        // Güvenlik olayı kaydı çağıranın akışını ASLA bozmaz (ör. 401 yanıtı 500'e dönmemeli)
        try {
            const record = this.toRecord(logEntry);
            if (!retain) {
                logger_service_1.logger.debug('security_event', record);
                return;
            }
            logger_service_1.logger[logEntry.level]('security_event', record);
            const sink = (0, securityEventStore_1.getSecurityEventSink)();
            if (!sink)
                return;
            // Yazım beklenmez: güvenlik olayı kaydı isteği yavaşlatmamalı
            Promise.resolve(sink(record)).catch(error => this.reportSinkFailure(error));
        }
        catch (error) {
            this.reportSinkFailure(error);
        }
    }
    reportSinkFailure(error) {
        var _a;
        try {
            logger_service_1.logger.warn('Security event could not be persisted', { error: (0, logSafety_util_1.maskErrorText)(String((_a = error === null || error === void 0 ? void 0 : error.message) !== null && _a !== void 0 ? _a : error)) });
        }
        catch (_b) {
            // günlükleyici de yoksa yapılacak bir şey yok
        }
    }
    /** Maskeli kayıt: sır/token/parola ve ham kişisel veri (IP, e-posta) içermez; hata yığını yazılmaz. */
    toRecord(logEntry) {
        var _a;
        const metadata = logEntry.metadata;
        const userId = metadata.userId
            ? EMAIL_LIKE_PATTERN.test(metadata.userId) ? hashIdentifier('user', metadata.userId) : maskText(metadata.userId)
            : undefined;
        const record = {
            occurredAt: metadata.timestamp,
            service: this.serviceName,
            eventType: metadata.eventType,
            severity: metadata.severity,
            level: logEntry.level,
            message: maskText(logEntry.message),
            correlationId: (_a = logEntry.correlationId) !== null && _a !== void 0 ? _a : this.generateCorrelationId(),
            requestId: metadata.requestId,
            userId,
            sessionHash: hashIdentifier('session', metadata.sessionId),
            ipHash: hashIdentifier('ip', metadata.ipAddress),
            userAgent: metadata.userAgent ? maskText(metadata.userAgent.slice(0, MAX_USER_AGENT_LENGTH)) : undefined,
            endpoint: metadata.endpoint ? (0, logSafety_util_1.sanitizeRequestUrl)(metadata.endpoint) : undefined,
            httpMethod: metadata.httpMethod,
            securityReason: metadata.securityReason ? maskText(metadata.securityReason) : undefined,
            blockedReason: metadata.blockedReason ? maskText(metadata.blockedReason) : undefined,
            attemptCount: metadata.attemptCount,
            blockDuration: metadata.blockDuration,
            additionalData: metadata.additionalData ? maskStructured(metadata.additionalData) : undefined,
            error: logEntry.error
                ? { name: logEntry.error.name, message: (0, logSafety_util_1.maskErrorText)(logEntry.error.message) }
                : undefined
        };
        // undefined alanlar Mongo'ya null olarak yazılmasın
        return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
    }
    collectMetrics(eventType, timestamp) {
        if (!this.metricsCollector)
            return;
        const metricsData = {
            eventType,
            serviceName: this.serviceName,
            count: 1,
            timestamp,
            labels: {
                event_type: eventType,
                service: this.serviceName,
                severity: (0, SecurityEventTypes_1.getEventSeverity)(eventType)
            }
        };
        this.metricsCollector(metricsData);
    }
    generateCorrelationId() {
        return `sec_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }
    sanitizeRequestData(data) {
        if (!data)
            return data;
        // Remove sensitive fields
        const sensitiveFields = ['password', 'token', 'secret', 'key', 'auth', 'authorization'];
        const sanitized = Object.assign({}, data);
        for (const field of sensitiveFields) {
            if (sanitized[field]) {
                sanitized[field] = '[REDACTED]';
            }
        }
        return sanitized;
    }
}
exports.SecurityLogger = SecurityLogger;
// Export a factory function for creating SecurityLogger instances
function createSecurityLogger(serviceName, metricsCollector) {
    return new SecurityLogger(serviceName, metricsCollector);
}
let serviceSecurityLogger;
/**
 * Bu sürecin servis adıyla (SERVICE_NAME, tüm dağıtımlarda tanımlı) güvenlik olayı yazıcısı.
 * moon-lib'in kendi middleware'leri (brute-force, CSRF, NoSQL, yetki) bunu kullanır (UC-4847).
 */
function getServiceSecurityLogger() {
    if (!serviceSecurityLogger) {
        serviceSecurityLogger = new SecurityLogger(process.env.SERVICE_NAME || 'unknown-service');
    }
    return serviceSecurityLogger;
}
// Export singleton instances for common services
exports.authSecurityLogger = new SecurityLogger('auth');
exports.catalogSecurityLogger = new SecurityLogger('catalog');
exports.ordersSecurityLogger = new SecurityLogger('orders');
exports.inventorySecurityLogger = new SecurityLogger('inventory');
exports.productsSecurityLogger = new SecurityLogger('products');
exports.pricingSecurityLogger = new SecurityLogger('pricing');
exports.integrationSecurityLogger = new SecurityLogger('integration');
exports.cdnSecurityLogger = new SecurityLogger('cdn');
exports.shopifySecurityLogger = new SecurityLogger('shopify');
exports.trendyolSecurityLogger = new SecurityLogger('trendyol');
exports.hepsiburadaSecurityLogger = new SecurityLogger('hepsiburada');
exports.idefixSecurityLogger = new SecurityLogger('idefix');
exports.ikasSecurityLogger = new SecurityLogger('ikas');
exports.tsoftSecurityLogger = new SecurityLogger('tsoft');
exports.ciceksepetiSecurityLogger = new SecurityLogger('ciceksepeti');
exports.woocommerceSecurityLogger = new SecurityLogger('woocommerce');
//# sourceMappingURL=SecurityLogger.js.map