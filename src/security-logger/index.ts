/**
 * Security Logger Module
 * 
 * Centralized security logging functionality for Moon Project microservices.
 * Provides structured logging capabilities to replace console.error usage
 * and enable comprehensive security monitoring and alerting.
 */

export {
    SecurityLogger,
    createSecurityLogger,
    getServiceSecurityLogger,
    authSecurityLogger,
    catalogSecurityLogger,
    ordersSecurityLogger,
    inventorySecurityLogger,
    productsSecurityLogger,
    pricingSecurityLogger,
    integrationSecurityLogger,
    cdnSecurityLogger,
    shopifySecurityLogger,
    trendyolSecurityLogger,
    hepsiburadaSecurityLogger,
    idefixSecurityLogger,
    ikasSecurityLogger,
    tsoftSecurityLogger,
    ciceksepetiSecurityLogger,
    woocommerceSecurityLogger
} from './SecurityLogger';

export {
    SecurityEventType,
    SecurityEventSeverity,
    SecurityEventMetadata,
    SecurityLogEntry,
    SecurityMetricsData,
    getEventSeverity
} from './SecurityEventTypes';

// UC-4847: güvenlik olaylarının ≥ 12 ay TTL'li Mongo saklaması
export {
    SECURITY_EVENT_RETENTION_DAYS,
    SECURITY_EVENT_TTL_SECONDS,
    SECURITY_EVENT_COLLECTION,
    SECURITY_EVENT_TTL_INDEX,
    SecurityEventRecord,
    SecurityEventSink,
    setSecurityEventSink,
    getSecurityEventSink,
    ensureSecurityEventTtlIndex,
    enableSecurityEventPersistence
} from './securityEventStore';