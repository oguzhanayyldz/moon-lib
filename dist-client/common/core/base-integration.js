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
Object.defineProperty(exports, "__esModule", { value: true });
exports.BaseIntegration = void 0;
const integrationCache_service_1 = require("../../services/integrationCache.service");
const redisWrapper_service_1 = require("../../services/redisWrapper.service");
const logger_service_1 = require("../../services/logger.service");
const commandCredentials_util_1 = require("../../utils/commandCredentials.util");
class BaseIntegration {
    constructor() {
        this.credentials = this.getDefaultCredentials();
    }
    validateSetupRequirements() {
        //Her entegrasyonda olması gereken ortak alanların kontrolü
        const requiredFields = ['user', 'platform', 'integration_active'];
        for (const field of requiredFields) {
            if (!this.credentials[field]) {
                throw new Error(`${field} is required`);
            }
        }
        if (!this.credentials) {
            throw new Error('Credentials are required');
        }
        if (!this.credentials.integration_active) {
            throw new Error('Integration is not active');
        }
        // Platform-specific validations
        this.validatePlatformCredentials();
    }
    setup(user, platform, credentials) {
        return __awaiter(this, void 0, void 0, function* () {
            if (credentials) {
                // UC-1408: komut yükündeki mühürlü (iv:authTag:ciphertext) değerler burada çözülür;
                // düz değerler (eski şekilli outbox kayıtları) aynen geçer.
                this.credentials = Object.assign(Object.assign(Object.assign({}, this.getDefaultCredentials()), (0, commandCredentials_util_1.unsealCommandCredentials)(credentials)), { user,
                    platform });
            }
            else {
                this.credentials.user = user;
                this.credentials.platform = platform;
            }
            this.validateSetupRequirements();
            yield this.connect();
            return this;
        });
    }
    getIntegrationType() {
        return this.type;
    }
    getPlatformName() {
        return this.platform;
    }
    getCredentials() {
        return this.credentials;
    }
    static getOrCreateCache(className) {
        if (!this.cacheMap.has(className)) {
            this.cacheMap.set(className, new integrationCache_service_1.IntegrationCacheService(className, {
                max: 1000,
                ttl: 1000 * 60 * 60 // 1 hour
            }));
        }
        return this.cacheMap.get(className);
    }
    /**
     * UC-4791: önbellek anahtarı. `settingsId` (bağlantı kimliği) yoksa BUGÜNKÜ anahtar `${userId}-${platformId}`
     * aynen döner (yayında önbellek sıfırlanmasın); varsa kimlik eklenir ve her bağlantı ayrı örnek tutar.
     * `invalidateUser` öneki (`${userId}-`) iki biçimi de kapsar.
     */
    static buildCacheKey(userId, platformId, settingsId) {
        return settingsId ? `${userId}-${platformId}-${settingsId}` : `${userId}-${platformId}`;
    }
    /** UC-4791: Redis token anahtarı; kimliksiz biçim bugünküyle aynı. */
    static buildTokenKey(userId, platformId, settingsId) {
        return settingsId
            ? `integration:${userId}:${platformId}:${settingsId}:tokens`
            : `integration:${userId}:${platformId}:tokens`;
    }
    static getFromCache(userId, platformId, settingsId) {
        const cache = BaseIntegration.getOrCreateCache(this.name);
        return cache.get(BaseIntegration.buildCacheKey(userId, platformId, settingsId));
    }
    static addToCache(userId, platformId, instance, settingsId) {
        const cache = BaseIntegration.getOrCreateCache(this.name);
        cache.set(BaseIntegration.buildCacheKey(userId, platformId, settingsId), instance);
    }
    static invalidateCache(userId, platformId, settingsId) {
        const cache = BaseIntegration.getOrCreateCache(this.name);
        cache.invalidate(BaseIntegration.buildCacheKey(userId, platformId, settingsId));
        redisWrapper_service_1.redisWrapper.client.del(BaseIntegration.buildTokenKey(userId, platformId, settingsId))
            .catch(err => logger_service_1.logger.error('Failed to delete tokens from Redis', { err }));
    }
    static invalidateUserCache(userId) {
        const cache = BaseIntegration.getOrCreateCache(this.name);
        cache.invalidateUser(userId);
        redisWrapper_service_1.redisWrapper.client.keys(`integration:${userId}:*:tokens`)
            .then(keys => {
            if (keys.length > 0) {
                return redisWrapper_service_1.redisWrapper.client.del(keys);
            }
        })
            .catch(err => logger_service_1.logger.error('Failed to delete user tokens from Redis', { err }));
    }
    static getCacheStats() {
        const cache = BaseIntegration.getOrCreateCache(this.name);
        return cache.getStats();
    }
}
exports.BaseIntegration = BaseIntegration;
// ===== CENTRALIZED STATIC CACHE SYSTEM =====
BaseIntegration.cacheMap = new Map();
