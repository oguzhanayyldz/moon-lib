import { IntegrationCacheService } from '../../services/integrationCache.service';
import { redisWrapper } from '../../services/redisWrapper.service';
import { logger } from '../../services/logger.service';
import { unsealCommandCredentials } from '../../utils/commandCredentials.util';

export abstract class BaseIntegration {
    protected credentials: any;
    protected type: string | undefined;
    protected platform: string | undefined;

    constructor() {
        this.credentials = this.getDefaultCredentials();
    }

    protected abstract getDefaultCredentials(): any;
    protected abstract validatePlatformCredentials(): void;
    protected abstract connect(): Promise<void>;

    validateSetupRequirements(): void {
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

    async setup(user: string, platform: string, credentials?: any): Promise<BaseIntegration> {
        if (credentials) {
            // UC-1408: komut yükündeki mühürlü (iv:authTag:ciphertext) değerler burada çözülür;
            // düz değerler (eski şekilli outbox kayıtları) aynen geçer.
            this.credentials = {
                ...this.getDefaultCredentials(),
                ...unsealCommandCredentials(credentials),
                user,
                platform
            };
        } else {
            this.credentials.user = user;
            this.credentials.platform = platform;
        }

        this.validateSetupRequirements();
        await this.connect();
        return this;
    }

    getIntegrationType(): string | undefined {
        return this.type;
    }

    getPlatformName(): string | undefined {
        return this.platform;
    }

    getCredentials(): any {
        return this.credentials;
    }

    // ===== CENTRALIZED STATIC CACHE SYSTEM =====
    private static cacheMap = new Map<string, IntegrationCacheService<any>>();

    private static getOrCreateCache(className: string): IntegrationCacheService<any> {
        if (!this.cacheMap.has(className)) {
            this.cacheMap.set(className, new IntegrationCacheService(className, {
                max: 1000,
                ttl: 1000 * 60 * 60 // 1 hour
            }));
        }
        return this.cacheMap.get(className)!;
    }

    /**
     * UC-4791: önbellek anahtarı. `settingsId` (bağlantı kimliği) yoksa BUGÜNKÜ anahtar `${userId}-${platformId}`
     * aynen döner (yayında önbellek sıfırlanmasın); varsa kimlik eklenir ve her bağlantı ayrı örnek tutar.
     * `invalidateUser` öneki (`${userId}-`) iki biçimi de kapsar.
     */
    static buildCacheKey(userId: string, platformId: string, settingsId?: string): string {
        return settingsId ? `${userId}-${platformId}-${settingsId}` : `${userId}-${platformId}`;
    }

    /** UC-4791: Redis token anahtarı; kimliksiz biçim bugünküyle aynı. */
    static buildTokenKey(userId: string, platformId: string, settingsId?: string): string {
        return settingsId
            ? `integration:${userId}:${platformId}:${settingsId}:tokens`
            : `integration:${userId}:${platformId}:tokens`;
    }

    static getFromCache<T extends BaseIntegration>(
        this: (new () => T) & typeof BaseIntegration,
        userId: string,
        platformId: string,
        settingsId?: string
    ): T | undefined {
        const cache = BaseIntegration.getOrCreateCache(this.name);
        return cache.get(BaseIntegration.buildCacheKey(userId, platformId, settingsId)) as T | undefined;
    }

    static addToCache<T extends BaseIntegration>(
        this: (new () => T) & typeof BaseIntegration,
        userId: string,
        platformId: string,
        instance: T,
        settingsId?: string
    ): void {
        const cache = BaseIntegration.getOrCreateCache(this.name);
        cache.set(BaseIntegration.buildCacheKey(userId, platformId, settingsId), instance);
    }

    static invalidateCache(userId: string, platformId: string, settingsId?: string): void {
        const cache = BaseIntegration.getOrCreateCache(this.name);
        cache.invalidate(BaseIntegration.buildCacheKey(userId, platformId, settingsId));
        redisWrapper.client.del(BaseIntegration.buildTokenKey(userId, platformId, settingsId))
            .catch(err => logger.error('Failed to delete tokens from Redis', { err }));
    }

    static invalidateUserCache(userId: string): void {
        const cache = BaseIntegration.getOrCreateCache(this.name);
        cache.invalidateUser(userId);
        redisWrapper.client.keys(`integration:${userId}:*:tokens`)
            .then(keys => {
                if (keys.length > 0) {
                    return redisWrapper.client.del(keys);
                }
            })
            .catch(err => logger.error('Failed to delete user tokens from Redis', { err }));
    }

    static getCacheStats() {
        const cache = BaseIntegration.getOrCreateCache(this.name);
        return cache.getStats();
    }
}
