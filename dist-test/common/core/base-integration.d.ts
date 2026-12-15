export declare abstract class BaseIntegration {
    protected credentials: any;
    protected type: string | undefined;
    protected platform: string | undefined;
    constructor();
    protected abstract getDefaultCredentials(): any;
    protected abstract validatePlatformCredentials(): void;
    protected abstract connect(): Promise<void>;
    validateSetupRequirements(): void;
    setup(user: string, platform: string, credentials?: any): Promise<BaseIntegration>;
    getIntegrationType(): string | undefined;
    getPlatformName(): string | undefined;
    getCredentials(): any;
    private static cacheMap;
    private static getOrCreateCache;
    /**
     * UC-4791: önbellek anahtarı. `settingsId` (bağlantı kimliği) yoksa BUGÜNKÜ anahtar `${userId}-${platformId}`
     * aynen döner (yayında önbellek sıfırlanmasın); varsa kimlik eklenir ve her bağlantı ayrı örnek tutar.
     * `invalidateUser` öneki (`${userId}-`) iki biçimi de kapsar.
     */
    static buildCacheKey(userId: string, platformId: string, settingsId?: string): string;
    /** UC-4791: Redis token anahtarı; kimliksiz biçim bugünküyle aynı. */
    static buildTokenKey(userId: string, platformId: string, settingsId?: string): string;
    static getFromCache<T extends BaseIntegration>(this: (new () => T) & typeof BaseIntegration, userId: string, platformId: string, settingsId?: string): T | undefined;
    static addToCache<T extends BaseIntegration>(this: (new () => T) & typeof BaseIntegration, userId: string, platformId: string, instance: T, settingsId?: string): void;
    static invalidateCache(userId: string, platformId: string, settingsId?: string): void;
    static invalidateUserCache(userId: string): void;
    static getCacheStats(): {
        size: number;
        max: number;
        ttl: number;
        calculatedSize: number;
    };
}
//# sourceMappingURL=base-integration.d.ts.map