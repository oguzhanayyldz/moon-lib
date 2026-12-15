import {
    SecurityEventType,
    SecurityEventSeverity,
    SecurityEventMetadata,
    SecurityLogEntry,
    SecurityMetricsData,
    getEventSeverity
} from './SecurityEventTypes';
import { createHmac } from 'crypto';
import { logger } from '../services/logger.service';
import {
    maskErrorText,
    maskLogMessageText,
    PERSONAL_DATA_MASK,
    redactPersonalData,
    redactPersonalDataText,
    redactSensitiveFields,
    redactSensitiveText,
    sanitizeRequestUrl
} from '../utils/logSafety.util';
import { getSecurityEventSink, SecurityEventRecord } from './securityEventStore';

const MAX_USER_AGENT_LENGTH = 256;
const EMAIL_LIKE_PATTERN = /@/;

/**
 * IP, oturum kimliği ve e-posta biçimli kimlikler için karşılaştırılabilir özet anahtarı (UC-4847).
 * Açık SECURITY_LOG_HASH_KEY yoksa her dağıtımda bulunan JWT_KEY'den HMAC ile türetilir (CSRF anahtarı
 * deseni). Hiçbiri yoksa (yerel/test) değer özetlenmez, tamamen maskelenir.
 */
function resolveHashKey(): string | undefined {
    const explicit = process.env.SECURITY_LOG_HASH_KEY;
    if (explicit) return explicit;
    const sessionKey = process.env.JWT_KEY;
    return sessionKey ? createHmac('sha256', sessionKey).update('moon-security-log-v1').digest('hex') : undefined;
}

function hashIdentifier(prefix: string, value: string | undefined): string | undefined {
    if (!value) return undefined;
    const key = resolveHashKey();
    if (!key) return PERSONAL_DATA_MASK;
    return `${prefix}:${createHmac('sha256', key).update(value).digest('hex').slice(0, 16)}`;
}

function maskText(text: string): string {
    return redactPersonalDataText(redactSensitiveText(maskLogMessageText(text)));
}

function maskStructured<T>(value: T): T {
    return redactPersonalData(redactSensitiveFields(value));
}

/**
 * SecurityLogger - Centralized Security Event Logging Service
 * 
 * Provides structured logging capabilities for security events across
 * all Moon Project microservices. Replaces console.error usage with
 * proper structured logging that can be aggregated and monitored.
 */
export class SecurityLogger {
    private serviceName: string;
    private metricsCollector?: (metrics: SecurityMetricsData) => void;
    
    constructor(
        serviceName: string,
        metricsCollector?: (metrics: SecurityMetricsData) => void
    ) {
        this.serviceName = serviceName;
        this.metricsCollector = metricsCollector;
    }
    
    /**
     * Log a security event with structured data
     */
    public logSecurityEvent(
        eventType: SecurityEventType,
        message: string,
        context: Partial<SecurityEventMetadata> = {},
        error?: Error
    ): void {
        this.recordEvent(eventType, message, context, error, true);
    }

    /**
     * `retain=false`: işletim kaydı (ör. metrics scrape bilgisi) — saklanmaz, yalnız debug düzeyinde yazılır.
     */
    private recordEvent(
        eventType: SecurityEventType,
        message: string,
        context: Partial<SecurityEventMetadata>,
        error: Error | undefined,
        retain: boolean
    ): void {
        const severity = getEventSeverity(eventType);
        const timestamp = new Date();
        const correlationId = this.generateCorrelationId();
        
        const metadata: SecurityEventMetadata = {
            eventType,
            severity,
            timestamp,
            serviceName: this.serviceName,
            ...context
        };
        
        const logEntry: SecurityLogEntry = {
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
    public logRateLimitViolation(
        ipAddress: string,
        endpoint: string,
        currentCount: number,
        maxAllowed: number,
        windowMs: number,
        additionalContext: Record<string, any> = {}
    ): void {
        this.logSecurityEvent(
            SecurityEventType.RATE_LIMIT_VIOLATION,
            `Rate limit exceeded: ${currentCount}/${maxAllowed} requests in ${windowMs}ms`,
            {
                ipAddress,
                endpoint,
                attemptCount: currentCount,
                additionalData: {
                    maxAllowed,
                    windowMs,
                    ...additionalContext
                }
            }
        );
    }
    
    /**
     * Log CSRF token validation failures
     */
    public logCSRFViolation(
        eventType: SecurityEventType.CSRF_TOKEN_MISSING | SecurityEventType.CSRF_TOKEN_INVALID | SecurityEventType.CSRF_TOKEN_EXPIRED,
        requestId: string,
        userId?: string,
        endpoint?: string,
        additionalContext: Record<string, any> = {}
    ): void {
        this.logSecurityEvent(
            eventType,
            `CSRF token validation failed: ${eventType}`,
            {
                requestId,
                userId,
                endpoint,
                additionalData: additionalContext
            }
        );
    }
    
    /**
     * Log brute force attempts
     */
    public logBruteForceAttempt(
        ipAddress: string,
        userId: string,
        attemptCount: number,
        isBlocked: boolean,
        blockDuration?: number,
        additionalContext: Record<string, any> = {}
    ): void {
        const eventType = isBlocked 
            ? SecurityEventType.BRUTE_FORCE_BLOCKED 
            : SecurityEventType.BRUTE_FORCE_ATTEMPT;
            
        this.logSecurityEvent(
            eventType,
            // IP mesaja yazılmaz (kişisel veri); kayıtta ipHash olarak bulunur
            `Brute force ${isBlocked ? 'blocked' : 'attempt'}: ${attemptCount} attempts`,
            {
                ipAddress,
                userId,
                attemptCount,
                blockDuration,
                blockedReason: isBlocked ? 'Exceeded maximum attempts' : undefined,
                additionalData: additionalContext
            }
        );
    }
    
    /**
     * Log input validation failures
     */
    public logInputValidationFailure(
        eventType: SecurityEventType,
        endpoint: string,
        requestData: any,
        validationErrors: string[],
        additionalContext: Record<string, any> = {}
    ): void {
        this.logSecurityEvent(
            eventType,
            `Input validation failed: ${validationErrors.join(', ')}`,
            {
                endpoint,
                securityReason: 'Input validation failure',
                additionalData: {
                    validationErrors,
                    requestDataSample: this.sanitizeRequestData(requestData),
                    ...additionalContext
                }
            }
        );
    }
    
    /**
     * Log security middleware errors
     */
    public logSecurityMiddlewareError(
        middlewareName: string,
        error: Error,
        requestContext: Record<string, any> = {}
    ): void {
        this.logSecurityEvent(
            SecurityEventType.SECURITY_MIDDLEWARE_ERROR,
            `Security middleware error in ${middlewareName}: ${error.message}`,
            {
                additionalData: {
                    middlewareName,
                    requestContext: this.sanitizeRequestData(requestContext)
                }
            },
            error
        );
    }
    
    /**
     * Log general security audit events
     */
    public logSecurityAudit(
        message: string,
        userId?: string,
        action?: string,
        resource?: string,
        additionalContext: Record<string, any> = {}
    ): void {
        this.logSecurityEvent(
            SecurityEventType.SECURITY_AUDIT_LOG,
            message,
            {
                userId,
                additionalData: {
                    action,
                    resource,
                    ...additionalContext
                }
            }
        );
    }
    
    /**
     * Create a convenience method for replacing console.error calls
     */
    public error(message: string, error?: Error, context: Record<string, any> = {}): void {
        this.logSecurityEvent(
            SecurityEventType.SECURITY_MIDDLEWARE_ERROR,
            message,
            {
                additionalData: context
            },
            error
        );
    }
    
    /**
     * Create a convenience method for warnings
     */
    public warn(message: string, context: Record<string, any> = {}): void {
        this.logSecurityEvent(
            SecurityEventType.SECURITY_AUDIT_LOG,
            message,
            {
                severity: SecurityEventSeverity.MEDIUM,
                additionalData: context
            }
        );
    }
    
    /**
     * Create a convenience method for info logs
     */
    public info(message: string, context: Record<string, any> = {}): void {
        // UC-4847: servisler bunu her metrics scrape'inde çağırıyor; güvenlik olayı değil, saklanmaz
        this.recordEvent(
            SecurityEventType.SECURITY_AUDIT_LOG,
            message,
            {
                severity: SecurityEventSeverity.LOW,
                additionalData: context
            },
            undefined,
            false
        );
    }
    
    // Private helper methods
    
    private mapSeverityToLogLevel(severity: SecurityEventSeverity): 'error' | 'warn' | 'info' | 'debug' {
        switch (severity) {
            case SecurityEventSeverity.CRITICAL:
            case SecurityEventSeverity.HIGH:
                return 'error';
            case SecurityEventSeverity.MEDIUM:
                return 'warn';
            case SecurityEventSeverity.LOW:
            default:
                return 'info';
        }
    }
    
    /**
     * UC-4847: olayı maskeli kayda çevirir, stdout'a yazar ve (açıksa) kalıcı saklamaya gönderir.
     * Önceden çıktı satırı yorumdaydı ve hiçbir olay hiçbir yere yazılmıyordu.
     */
    private outputStructuredLog(logEntry: SecurityLogEntry, retain: boolean): void {
        // Güvenlik olayı kaydı çağıranın akışını ASLA bozmaz (ör. 401 yanıtı 500'e dönmemeli)
        try {
            const record = this.toRecord(logEntry);

            if (!retain) {
                logger.debug('security_event', record);
                return;
            }

            logger[logEntry.level]('security_event', record);

            const sink = getSecurityEventSink();
            if (!sink) return;
            // Yazım beklenmez: güvenlik olayı kaydı isteği yavaşlatmamalı
            Promise.resolve(sink(record)).catch(error => this.reportSinkFailure(error));
        } catch (error) {
            this.reportSinkFailure(error);
        }
    }

    private reportSinkFailure(error: unknown): void {
        try {
            logger.warn('Security event could not be persisted', { error: maskErrorText(String((error as Error)?.message ?? error)) });
        } catch {
            // günlükleyici de yoksa yapılacak bir şey yok
        }
    }

    /** Maskeli kayıt: sır/token/parola ve ham kişisel veri (IP, e-posta) içermez; hata yığını yazılmaz. */
    private toRecord(logEntry: SecurityLogEntry): SecurityEventRecord {
        const metadata = logEntry.metadata;
        const userId = metadata.userId
            ? EMAIL_LIKE_PATTERN.test(metadata.userId) ? hashIdentifier('user', metadata.userId) : maskText(metadata.userId)
            : undefined;
        const record: SecurityEventRecord = {
            occurredAt: metadata.timestamp,
            service: this.serviceName,
            eventType: metadata.eventType,
            severity: metadata.severity,
            level: logEntry.level,
            message: maskText(logEntry.message),
            correlationId: logEntry.correlationId ?? this.generateCorrelationId(),
            requestId: metadata.requestId,
            userId,
            sessionHash: hashIdentifier('session', metadata.sessionId),
            ipHash: hashIdentifier('ip', metadata.ipAddress),
            userAgent: metadata.userAgent ? maskText(metadata.userAgent.slice(0, MAX_USER_AGENT_LENGTH)) : undefined,
            endpoint: metadata.endpoint ? sanitizeRequestUrl(metadata.endpoint) : undefined,
            httpMethod: metadata.httpMethod,
            securityReason: metadata.securityReason ? maskText(metadata.securityReason) : undefined,
            blockedReason: metadata.blockedReason ? maskText(metadata.blockedReason) : undefined,
            attemptCount: metadata.attemptCount,
            blockDuration: metadata.blockDuration,
            additionalData: metadata.additionalData ? maskStructured(metadata.additionalData) : undefined,
            error: logEntry.error
                ? { name: logEntry.error.name, message: maskErrorText(logEntry.error.message) }
                : undefined
        };
        // undefined alanlar Mongo'ya null olarak yazılmasın
        return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined)) as SecurityEventRecord;
    }
    
    private collectMetrics(eventType: SecurityEventType, timestamp: Date): void {
        if (!this.metricsCollector) return;
        
        const metricsData: SecurityMetricsData = {
            eventType,
            serviceName: this.serviceName,
            count: 1,
            timestamp,
            labels: {
                event_type: eventType,
                service: this.serviceName,
                severity: getEventSeverity(eventType)
            }
        };
        
        this.metricsCollector(metricsData);
    }
    
    private generateCorrelationId(): string {
        return `sec_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }
    
    private sanitizeRequestData(data: any): any {
        if (!data) return data;
        
        // Remove sensitive fields
        const sensitiveFields = ['password', 'token', 'secret', 'key', 'auth', 'authorization'];
        const sanitized = { ...data };
        
        for (const field of sensitiveFields) {
            if (sanitized[field]) {
                sanitized[field] = '[REDACTED]';
            }
        }
        
        return sanitized;
    }
}

// Export a factory function for creating SecurityLogger instances
export function createSecurityLogger(
    serviceName: string,
    metricsCollector?: (metrics: SecurityMetricsData) => void
): SecurityLogger {
    return new SecurityLogger(serviceName, metricsCollector);
}

let serviceSecurityLogger: SecurityLogger | undefined;

/**
 * Bu sürecin servis adıyla (SERVICE_NAME, tüm dağıtımlarda tanımlı) güvenlik olayı yazıcısı.
 * moon-lib'in kendi middleware'leri (brute-force, CSRF, NoSQL, yetki) bunu kullanır (UC-4847).
 */
export function getServiceSecurityLogger(): SecurityLogger {
    if (!serviceSecurityLogger) {
        serviceSecurityLogger = new SecurityLogger(process.env.SERVICE_NAME || 'unknown-service');
    }
    return serviceSecurityLogger;
}

// Export singleton instances for common services
export const authSecurityLogger = new SecurityLogger('auth');
export const catalogSecurityLogger = new SecurityLogger('catalog');
export const ordersSecurityLogger = new SecurityLogger('orders');
export const inventorySecurityLogger = new SecurityLogger('inventory');
export const productsSecurityLogger = new SecurityLogger('products');
export const pricingSecurityLogger = new SecurityLogger('pricing');
export const integrationSecurityLogger = new SecurityLogger('integration');
export const cdnSecurityLogger = new SecurityLogger('cdn');
export const shopifySecurityLogger = new SecurityLogger('shopify');
export const trendyolSecurityLogger = new SecurityLogger('trendyol');
export const hepsiburadaSecurityLogger = new SecurityLogger('hepsiburada');
export const idefixSecurityLogger = new SecurityLogger('idefix');
export const ikasSecurityLogger = new SecurityLogger('ikas');
export const tsoftSecurityLogger = new SecurityLogger('tsoft');
export const ciceksepetiSecurityLogger = new SecurityLogger('ciceksepeti');
export const woocommerceSecurityLogger = new SecurityLogger('woocommerce');