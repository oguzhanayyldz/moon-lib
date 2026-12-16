"use strict";
/**
 * Security Logger Module
 *
 * Centralized security logging functionality for Moon Project microservices.
 * Provides structured logging capabilities to replace console.error usage
 * and enable comprehensive security monitoring and alerting.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.enableSecurityEventPersistence = exports.ensureSecurityEventTtlIndex = exports.getSecurityEventSink = exports.setSecurityEventSink = exports.SECURITY_EVENT_TTL_INDEX = exports.SECURITY_EVENT_COLLECTION = exports.SECURITY_EVENT_TTL_SECONDS = exports.SECURITY_EVENT_RETENTION_DAYS = exports.getEventSeverity = exports.SecurityEventSeverity = exports.SecurityEventType = exports.woocommerceSecurityLogger = exports.ciceksepetiSecurityLogger = exports.tsoftSecurityLogger = exports.ikasSecurityLogger = exports.idefixSecurityLogger = exports.hepsiburadaSecurityLogger = exports.trendyolSecurityLogger = exports.shopifySecurityLogger = exports.cdnSecurityLogger = exports.integrationSecurityLogger = exports.pricingSecurityLogger = exports.productsSecurityLogger = exports.inventorySecurityLogger = exports.ordersSecurityLogger = exports.catalogSecurityLogger = exports.authSecurityLogger = exports.getServiceSecurityLogger = exports.createSecurityLogger = exports.SecurityLogger = void 0;
var SecurityLogger_1 = require("./SecurityLogger");
Object.defineProperty(exports, "SecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.SecurityLogger; } });
Object.defineProperty(exports, "createSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.createSecurityLogger; } });
Object.defineProperty(exports, "getServiceSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.getServiceSecurityLogger; } });
Object.defineProperty(exports, "authSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.authSecurityLogger; } });
Object.defineProperty(exports, "catalogSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.catalogSecurityLogger; } });
Object.defineProperty(exports, "ordersSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.ordersSecurityLogger; } });
Object.defineProperty(exports, "inventorySecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.inventorySecurityLogger; } });
Object.defineProperty(exports, "productsSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.productsSecurityLogger; } });
Object.defineProperty(exports, "pricingSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.pricingSecurityLogger; } });
Object.defineProperty(exports, "integrationSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.integrationSecurityLogger; } });
Object.defineProperty(exports, "cdnSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.cdnSecurityLogger; } });
Object.defineProperty(exports, "shopifySecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.shopifySecurityLogger; } });
Object.defineProperty(exports, "trendyolSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.trendyolSecurityLogger; } });
Object.defineProperty(exports, "hepsiburadaSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.hepsiburadaSecurityLogger; } });
Object.defineProperty(exports, "idefixSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.idefixSecurityLogger; } });
Object.defineProperty(exports, "ikasSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.ikasSecurityLogger; } });
Object.defineProperty(exports, "tsoftSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.tsoftSecurityLogger; } });
Object.defineProperty(exports, "ciceksepetiSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.ciceksepetiSecurityLogger; } });
Object.defineProperty(exports, "woocommerceSecurityLogger", { enumerable: true, get: function () { return SecurityLogger_1.woocommerceSecurityLogger; } });
var SecurityEventTypes_1 = require("./SecurityEventTypes");
Object.defineProperty(exports, "SecurityEventType", { enumerable: true, get: function () { return SecurityEventTypes_1.SecurityEventType; } });
Object.defineProperty(exports, "SecurityEventSeverity", { enumerable: true, get: function () { return SecurityEventTypes_1.SecurityEventSeverity; } });
Object.defineProperty(exports, "getEventSeverity", { enumerable: true, get: function () { return SecurityEventTypes_1.getEventSeverity; } });
// UC-4847: güvenlik olaylarının ≥ 12 ay TTL'li Mongo saklaması
var securityEventStore_1 = require("./securityEventStore");
Object.defineProperty(exports, "SECURITY_EVENT_RETENTION_DAYS", { enumerable: true, get: function () { return securityEventStore_1.SECURITY_EVENT_RETENTION_DAYS; } });
Object.defineProperty(exports, "SECURITY_EVENT_TTL_SECONDS", { enumerable: true, get: function () { return securityEventStore_1.SECURITY_EVENT_TTL_SECONDS; } });
Object.defineProperty(exports, "SECURITY_EVENT_COLLECTION", { enumerable: true, get: function () { return securityEventStore_1.SECURITY_EVENT_COLLECTION; } });
Object.defineProperty(exports, "SECURITY_EVENT_TTL_INDEX", { enumerable: true, get: function () { return securityEventStore_1.SECURITY_EVENT_TTL_INDEX; } });
Object.defineProperty(exports, "setSecurityEventSink", { enumerable: true, get: function () { return securityEventStore_1.setSecurityEventSink; } });
Object.defineProperty(exports, "getSecurityEventSink", { enumerable: true, get: function () { return securityEventStore_1.getSecurityEventSink; } });
Object.defineProperty(exports, "ensureSecurityEventTtlIndex", { enumerable: true, get: function () { return securityEventStore_1.ensureSecurityEventTtlIndex; } });
Object.defineProperty(exports, "enableSecurityEventPersistence", { enumerable: true, get: function () { return securityEventStore_1.enableSecurityEventPersistence; } });
//# sourceMappingURL=index.js.map