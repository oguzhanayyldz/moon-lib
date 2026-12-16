import mongoose from 'mongoose';
import { createOutboxModel } from './models/outbox.schema';
import { createDeadLetterModel } from './models/deadLetter.schema';
import { createExcelJobModel } from './models/excelJob.schema';
import { createIntegrationCategoryModel } from './models/integrationCategory.schema';
import { createIntegrationBrandModel } from './models/integrationBrand.schema';
import { createIntegrationCategoryAttributesModel } from './models/integrationCategoryAttributes.schema';
import { createIntegrationRequestLogModel, ensureIntegrationRequestLogTtlIndex } from './models/integrationRequestLog.schema';
import { ensureRetentionTtlIndexes } from './models/retentionTtlIndex';
import { logger as moonLogger } from './services/logger.service';
import { enableSecurityEventPersistence } from './security-logger/securityEventStore';

// Models
export * from './models/base/base.schema';
export * from './models/outbox.schema';
export * from './models/deadLetter.schema';
export * from './models/integrationCategory.schema';
export * from './models/integrationBrand.schema';
export * from './models/integrationCategoryAttributes.schema';
export * from './models/integrationRequestLog.schema';
export * from './models/retentionTtlIndex';
export * from './models/excelJob.schema';
export * from './models/sessionRevocation.schema';

// Services
export * from './services/natsWrapper.service';
export * from './services/tracer.service';
export * from './services/redisWrapper.service';
export * from './services/retryManager';
export * from './services/logger.service';
export * from './services/integrationRouter.service';
export * from './services/integrationRequestLog.service';
export * from './services/baseApiClient.service';
export * from './services/circuitBreaker.service';
export * from './services/entityDeletionRegistry';
export * from './services/enhancedEntityDeletionRegistry';
export * from './services/batchProcessingEngine.service';
export * from './services/strategyCache.service';
export * from './services/integrationCache.service';
export * from './services/credentials.service';

// Excel utilities
export * from './services/excel/excelGenerator.service';
export * from './services/excel/excelParser.service';
export * from './services/sharedExcel.service';

// Response Interpreters
export * from './services/response-interpreters/base.interpreter';
export * from './services/response-interpreters/trendyol.interpreter';
export * from './services/response-interpreters/shopify.interpreter';
export * from './services/response-interpreters/hepsiburada.interpreter';
export * from './services/response-interpreters/ikas.interpreter';
export * from './services/response-interpreters/hepsijet.interpreter';
export * from './services/response-interpreters/tsoft.interpreter';
export * from './services/response-interpreters/ciceksepeti.interpreter';
export * from './services/response-interpreters/woocommerce.interpreter';
export * from './services/response-interpreters/interpreter.factory';

// Enums
export * from './enums/operation-type.enum';
export * from './common/enums/aras-status.enum';
export * from './common/enums/yurtici-status.enum';
export * from './common/enums/hepsijet-status.enum';

// Constants
export * from './common/constants/integration-commands';
export * from './common/constants/command-item-summary';
export * from './common/constants/cargo-label-support.constants';
export * from './common/constants/amazon-marketplaces.constants';

// Security
export * from './security/SecurityValidator';
export * from './security/RateLimiter';
export * from './security/BruteForceProtection';
export * from './security/SecurityHeaders';
export * from './security/SecurityManager';
export * from './security/MicroserviceSecurityService';

// Security Logger
export * from './security-logger';

// Metrics
export * from './metrics/EventMetrics';
export * from './metrics/OwnershipMetrics';
export * from './middleware/httpMetrics';

// Performance Optimizations
// Redis connection pooling handled by redisWrapper.service

// Utils
export * from './utils/optimisticLocking.util';
export * from './utils/versionEventOutbox.util';
export * from './utils/entityDeletedOutbox.util';
export * from './utils/versionEventLease.util';
export * from './utils/typeGuards.util';
export * from './utils/performanceMonitor.util';
export * from './utils/audit-helper';
export * from './utils/batchOperationHelpers.util';
export * from './utils/redisFailoverManager';
export * from './utils/redisEnvScope.util';
export * from './utils/commandFailureKind.util';
export * from './utils/userContext.util';
export * from './utils/encryption.util';
export * from './utils/commandCredentials.util';
export * from './utils/costSource.util';
export * from './utils/authFailureTracker.util';
export * from './utils/authFailureResponseSummary.util';
export * from './utils/logSafety.util';
export * from './utils/redisConnection.util';
export * from './utils/integrationRequestLogPolicy.util';
export * from './utils/testMode.util';

// Database - MongoDB Atlas Native Transactions
export * from './database';

// Middleware - Transaction Middleware
export * from './middleware';

// Jobs
export * from './jobs/eventPublisher.job';
export * from './jobs/deadLetterProcessor.job';

// Events
export * from './events/publishers/userCreated.publisher';
export * from './events/publishers/userUpdated.publisher';
export * from './events/publishers/userConfigUpdated.publisher';
export * from './events/publishers/productCreated.publisher';
export * from './events/publishers/productUpdated.publisher';
export * from './events/publishers/productIntegrationCreated.publisher';
export * from './events/publishers/productIntegrationSynced.publisher';
// Combination/PPL/RPL publisher export'ları kaldırıldı (issue #507)
export * from './events/publishers/integrationCommand.publisher';
export * from './events/publishers/integrationCommandResult.publisher';
export * from './events/publishers/stockUpdateConfirmed.publisher';
export * from './events/publishers/productPreMatchUpdated.publisher';
export * from './events/publishers/productStockCreated.publisher';
export * from './events/publishers/productStockUpdated.publisher';
export * from './events/publishers/stockCreated.publisher';
export * from './events/publishers/stockUpdated.publisher';
export * from './events/publishers/orderCreated.publisher';
export * from './events/publishers/orderUpdated.publisher';
export * from './events/publishers/orderProductUpdated.publisher';
export * from './events/publishers/orderStatusUpdated.publisher';
export * from './utils/duplicateKeyError.util';
export * from './utils/eventErrorClassification.util';
export * from './utils/itemErrorCollector.util';
export * from './utils/lockHeartbeat.util';
export * from './utils/ssrfGuard.util';
export * from './events/retryableListener';
export * from './events/listeners/BaseModernEntityDeletedListener';
export * from './events/listeners/BaseUserSessionsRevokedListener';
export * from './events/publishers/deleteProductImagesCompletedPublisher.publisher';
export * from './events/publishers/deleteProductImagesPublisher.publisher';
export * from './events/publishers/importImagesFromUrlsCompletedPublisher.publisher';
export * from './events/publishers/importImagesFromUrlsPublisher.publisher';
export * from './events/publishers/notificationCreated.publisher';
export * from './events/publishers/newsletterEmailRequested.publisher';
export * from './events/publishers/userSessionsRevoked.publisher';
export * from './events/publishers/stockCountStarted.publisher';
export * from './events/publishers/stockCountFinished.publisher';
export * from './events/publishers/productPriceIntegrationUpdated.publisher';
export * from './events/publishers/productPriceUpdated.publisher';
export * from './events/publishers/productCostUpdated.publisher';
export * from './events/publishers/orderProductCostAssigned.publisher';
export * from './events/publishers/marketplaceSettlementsFetched.publisher';
export * from './events/publishers/fbaStockReported.publisher';
export * from './events/publishers/productStockIntegrationUpdated.publisher';
export * from './events/publishers/productImageIntegrationUpdated.publisher';
export * from './events/publishers/catalogMappingCreated.publisher';
export * from './events/publishers/orderIntegrationCreated.publisher';
export * from './events/retryableListener';
export * from './events/publishers/integrationCreated.publisher';
export * from './events/publishers/integrationUpdated.publisher';
export * from './events/publishers/userIntegrationSettings.publisher';
export * from './events/publishers/orderIntegrationStatusUpdated.publisher';
export * from './events/publishers/productMatched.publisher';
export * from './events/publishers/entityVersionUpdated.publisher';
export * from './events/publishers/syncRequested.publisher';
export * from './events/publishers/invoiceCreated.publisher';
export * from './events/publishers/invoiceFormalized.publisher';
export * from './events/publishers/invoiceFailed.publisher';
export * from './events/publishers/excelFileGenerated.publisher';
export * from './events/publishers/excelFileStored.publisher';
export * from './events/publishers/platformCategorySynced.publisher';
export * from './events/publishers/platformBrandSynced.publisher';
export * from './events/publishers/categoryCreated.publisher';
export * from './events/publishers/categoryUpdated.publisher';
export * from './events/publishers/brandCreated.publisher';
export * from './events/publishers/brandUpdated.publisher';
export * from './events/publishers/customerUpdated.publisher';
export * from './events/publishers/customerAddressUpdated.publisher';
export * from './events/publishers/catalogMappingUpdated.publisher';
export * from './events/publishers/updateOrderCargoLabel.publisher';
export * from './events/publishers/orderWorkPackageInfoBulkUpdated.publisher';
export * from './events/publishers/subscriptionUpdated.publisher';
export * from './events/publishers/subscriptionPaymentCompleted.publisher';
export * from './events/publishers/subscriptionPaymentFailed.publisher';
export * from './events/publishers/subscriptionInvoiceCreated.publisher';
export * from './events/publishers/priceProcessingCompleted.publisher';
export * from './events/publishers/integrationAuthFailureExceeded.publisher';

// 🚀 Complete Common Utilities (replaces @xmoonx/common functionality)
// Error Handling - Complete Set
export * from './common/errors';
export * from './common/events';
export * from './common/interfaces';
export * from './common/middlewares';
export * from './common/types';
export * from './common/methods';
export * from './common/core';
export * from './common/validators';
export * from './common/strategies';

// Config - Shared Configurations
export * from './config/multer.config';

// Model başlatma fonksiyonu
export const initializeModels = (connection: mongoose.Connection): void => {
    createOutboxModel(connection);
    createDeadLetterModel(connection);
    createExcelJobModel(connection);
    // UC-1056: OUTBOX_RETENTION_DAYS / DEADLETTER_RETENTION_DAYS tanımlıysa saklama TTL'i
    ensureRetentionTtlIndexes(connection, moonLogger);
    // UC-4847: güvenlik olayları bu servisin veritabanında 400 gün (TTL) saklanır
    void enableSecurityEventPersistence(connection, moonLogger);
};

export const initializeModelsForIntegration = (connection: mongoose.Connection): void => {
    createOutboxModel(connection);
    createDeadLetterModel(connection);
    createExcelJobModel(connection);
    createIntegrationCategoryModel(connection);
    createIntegrationBrandModel(connection);
    createIntegrationCategoryAttributesModel(connection);
    createIntegrationRequestLogModel(connection);
    // UC-1056: OUTBOX_RETENTION_DAYS / DEADLETTER_RETENTION_DAYS tanımlıysa saklama TTL'i
    ensureRetentionTtlIndexes(connection, moonLogger);
    // UC-4847: güvenlik olayları bu servisin veritabanında 400 gün (TTL) saklanır
    void enableSecurityEventPersistence(connection, moonLogger);
    // UC-962: istek loglarına 7 günlük TTL — başlangıcı bekletmez, hata servisi durdurmaz
    ensureIntegrationRequestLogTtlIndex(connection)
        .then(result => moonLogger.info(`Integration request log TTL index: ${result}`))
        .catch(error => moonLogger.warn('Integration request log TTL index could not be ensured', {
            error: (error as Error)?.message
        }));
}