/**
 * UC-4791: bağlantı kimliği (`settingsId`) zincire eklenir — önbellek, hata sayacı, istek günlüğü, olay tipleri.
 * Kimlik YOKSA bugünkü anahtarlar bayt bayt aynı kalmalı (yayında önbellek ve sayaç sıfırlanmasın).
 */
const store: Record<string, any> = {};

jest.mock('../services/redisWrapper.service', () => {
    const client = {
        incr: jest.fn((key: string) => {
            const next = (parseInt(store[key] || '0', 10) || 0) + 1;
            store[key] = String(next);
            return Promise.resolve(next);
        }),
        expire: jest.fn(() => Promise.resolve(1)),
        del: jest.fn((key: string | string[]) => {
            const keys = Array.isArray(key) ? key : [key];
            let removed = 0;
            for (const k of keys) {
                if (store[k] !== undefined) {
                    delete store[k];
                    removed++;
                }
            }
            return Promise.resolve(removed);
        }),
        get: jest.fn((key: string) => Promise.resolve(store[key] ?? null)),
        keys: jest.fn(() => Promise.resolve([])),
        sAdd: jest.fn((key: string, member: string) => {
            if (!(store[key] instanceof Set)) store[key] = new Set<string>();
            store[key].add(member);
            return Promise.resolve(1);
        }),
        sMembers: jest.fn((key: string) =>
            Promise.resolve(store[key] instanceof Set ? Array.from(store[key] as Set<string>) : [])),
        sRem: jest.fn(() => Promise.resolve(1))
    };
    return { redisWrapper: { client } };
});

jest.mock('../models/outbox.schema', () => ({
    createOutboxModel: () => ({
        build: (attrs: any) => ({ ...attrs, save: jest.fn().mockResolvedValue(true) })
    })
}));

jest.mock('../utils/optimisticLocking.util', () => ({
    OptimisticLockingUtil: { saveWithRetry: jest.fn().mockResolvedValue(true) }
}));

import { BaseIntegration } from '../common/core/base-integration';
import { AuthFailureTracker } from '../utils/authFailureTracker.util';
import { IntegrationRequestLogService } from '../services/integrationRequestLog.service';
import { redisWrapper } from '../services/redisWrapper.service';
import type { IntegrationCommandEvent } from '../common/events/integration-command-event';
import type { IntegrationCommandResultEvent } from '../common/events/integration-command-result-event';

class FakeIntegration extends BaseIntegration {
    protected getDefaultCredentials() { return {}; }
    protected validatePlatformCredentials(): void { /* yok */ }
    protected async connect(): Promise<void> { /* yok */ }
}

const mockClient = redisWrapper.client as jest.Mocked<any>;

beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
    jest.clearAllMocks();
});

describe('olay tipleri', () => {
    it('komut ve sonuç olayı settingsId taşıyabilir; eski şekil derlenir', () => {
        const legacy: IntegrationCommandEvent['data'] = { requestId: 'r', user: 'u', platform: 'trendyol' as any, command: 'c' };
        const scoped: IntegrationCommandEvent['data'] = { ...legacy, settingsId: 's1' };
        const legacyResult: IntegrationCommandResultEvent['data'] = {
            requestId: 'r', user: 'u', platform: 'trendyol' as any, command: 'c', success: true, timestamp: 't'
        };
        const scopedResult: IntegrationCommandResultEvent['data'] = { ...legacyResult, settingsId: 's1' };
        expect(legacy.settingsId).toBeUndefined();
        expect(scoped.settingsId).toBe('s1');
        expect(legacyResult.settingsId).toBeUndefined();
        expect(scopedResult.settingsId).toBe('s1');
    });
});

describe('BaseIntegration örnek önbelleği', () => {
    it('kimliksiz anahtar ESKİ biçimde kalır: `${user}-${platform}`', () => {
        expect(BaseIntegration.buildCacheKey('u1', 'p1')).toBe('u1-p1');
        expect(BaseIntegration.buildCacheKey('u1', 'p1', undefined)).toBe('u1-p1');
        expect(BaseIntegration.buildCacheKey('u1', 'p1', '')).toBe('u1-p1');
    });

    it('kimlikli anahtar kimlikten ayrılır', () => {
        expect(BaseIntegration.buildCacheKey('u1', 'p1', 's1')).toBe('u1-p1-s1');
        expect(BaseIntegration.buildCacheKey('u1', 'p1', 's1')).not.toBe(BaseIntegration.buildCacheKey('u1', 'p1', 's2'));
    });

    it('iki bağlantının örneği karışmaz; kimliksiz örnek ikisinden de ayrıdır', () => {
        const a = new FakeIntegration();
        const b = new FakeIntegration();
        const legacy = new FakeIntegration();
        FakeIntegration.addToCache('u1', 'p1', a, 's1');
        FakeIntegration.addToCache('u1', 'p1', b, 's2');
        FakeIntegration.addToCache('u1', 'p1', legacy);
        expect(FakeIntegration.getFromCache('u1', 'p1', 's1')).toBe(a);
        expect(FakeIntegration.getFromCache('u1', 'p1', 's2')).toBe(b);
        expect(FakeIntegration.getFromCache('u1', 'p1')).toBe(legacy);
        expect(FakeIntegration.getFromCache('u1', 'p1', 's3')).toBeUndefined();
    });

    it('bir bağlantıyı geçersiz kılmak diğerine dokunmaz', () => {
        const a = new FakeIntegration();
        const b = new FakeIntegration();
        FakeIntegration.addToCache('u2', 'p2', a, 's1');
        FakeIntegration.addToCache('u2', 'p2', b, 's2');
        FakeIntegration.invalidateCache('u2', 'p2', 's1');
        expect(FakeIntegration.getFromCache('u2', 'p2', 's1')).toBeUndefined();
        expect(FakeIntegration.getFromCache('u2', 'p2', 's2')).toBe(b);
    });

    it('kimliksiz geçersiz kılma yalnız eski anahtarı siler ve ESKİ Redis token anahtarını kullanır', () => {
        const a = new FakeIntegration();
        const legacy = new FakeIntegration();
        FakeIntegration.addToCache('u3', 'p3', a, 's1');
        FakeIntegration.addToCache('u3', 'p3', legacy);
        FakeIntegration.invalidateCache('u3', 'p3');
        expect(FakeIntegration.getFromCache('u3', 'p3')).toBeUndefined();
        expect(FakeIntegration.getFromCache('u3', 'p3', 's1')).toBe(a);
        expect(mockClient.del).toHaveBeenCalledWith('integration:u3:p3:tokens');
    });

    it('kimlikli geçersiz kılma kimliğe özgü Redis token anahtarını siler', () => {
        FakeIntegration.invalidateCache('u4', 'p4', 's9');
        expect(mockClient.del).toHaveBeenCalledWith('integration:u4:p4:s9:tokens');
    });

    it('kullanıcı geneli geçersiz kılma kimlikli örnekleri de kaldırır', () => {
        const a = new FakeIntegration();
        FakeIntegration.addToCache('u5', 'p5', a, 's1');
        FakeIntegration.invalidateUserCache('u5');
        expect(FakeIntegration.getFromCache('u5', 'p5', 's1')).toBeUndefined();
    });
});

describe('AuthFailureTracker anahtarları', () => {
    it('kimliksiz anahtarlar ESKİ biçimde kalır', () => {
        expect(AuthFailureTracker.getKey('u', 'i', 'FETCH_ORDERS')).toBe('integration:auth-failures:u:i:FETCH_ORDERS');
        expect(AuthFailureTracker.getKey('u', 'i')).toBe('integration:auth-failures:u:i:OTHER');
        expect(AuthFailureTracker.getFailedOpsKey('u', 'i')).toBe('integration:auth-failed-ops:u:i');
    });

    it('kimlikli anahtarlar kimlikten ayrılır', () => {
        expect(AuthFailureTracker.getKey('u', 'i', 'FETCH_ORDERS', 's1')).toBe('integration:auth-failures:u:i:FETCH_ORDERS:s1');
        expect(AuthFailureTracker.getFailedOpsKey('u', 'i', 's1')).toBe('integration:auth-failed-ops:u:i:s1');
    });

    it('bir bağlantının hataları diğerinin sayacını artırmaz', async () => {
        const ctx = { userId: 'u', integrationId: 'i', integrationName: 'trendyol', threshold: 50 };
        await AuthFailureTracker.increment({ ...ctx, settingsId: 's1' }, 401, 'x', 'FETCH_ORDERS');
        await AuthFailureTracker.increment({ ...ctx, settingsId: 's1' }, 401, 'x', 'FETCH_ORDERS');
        await AuthFailureTracker.increment({ ...ctx, settingsId: 's2' }, 401, 'x', 'FETCH_ORDERS');
        await AuthFailureTracker.increment(ctx, 401, 'x', 'FETCH_ORDERS');
        expect(await AuthFailureTracker.get('u', 'i', 'FETCH_ORDERS', 's1')).toBe(2);
        expect(await AuthFailureTracker.get('u', 'i', 'FETCH_ORDERS', 's2')).toBe(1);
        expect(await AuthFailureTracker.get('u', 'i', 'FETCH_ORDERS')).toBe(1);
    });

    it('bir bağlantının sıfırlanması diğerini silmez', async () => {
        const ctx = { userId: 'u', integrationId: 'i', integrationName: 'trendyol', threshold: 50 };
        await AuthFailureTracker.increment({ ...ctx, settingsId: 's1' }, 401, 'x', 'FETCH_ORDERS');
        await AuthFailureTracker.increment({ ...ctx, settingsId: 's2' }, 401, 'x', 'FETCH_ORDERS');
        await AuthFailureTracker.reset('u', 'i', 'FETCH_ORDERS', 's1');
        expect(await AuthFailureTracker.get('u', 'i', 'FETCH_ORDERS', 's1')).toBe(0);
        expect(await AuthFailureTracker.get('u', 'i', 'FETCH_ORDERS', 's2')).toBe(1);
        await AuthFailureTracker.reset('u', 'i', undefined, 's2');
        expect(await AuthFailureTracker.get('u', 'i', 'FETCH_ORDERS', 's2')).toBe(0);
    });

    it('eşik aşımı olayı kimliği taşır; kimliksizde alan hiç yazılmaz', async () => {
        const ctx = { userId: 'u', integrationId: 'i', integrationName: 'trendyol', threshold: 1 };
        const builds: any[] = [];
        jest.spyOn(require('../models/outbox.schema'), 'createOutboxModel')
            .mockImplementation(() => ({ build: (a: any) => { builds.push(a); return { ...a }; } }));
        AuthFailureTracker.initialize({} as any);
        await AuthFailureTracker.increment({ ...ctx, settingsId: 's1' }, 401, 'x', 'FETCH_ORDERS', { definite: true });
        await AuthFailureTracker.increment(ctx, 401, 'x', 'FETCH_ORDERS', { definite: true });
        expect(builds).toHaveLength(2);
        expect(builds[0].payload.settingsId).toBe('s1');
        expect('settingsId' in builds[1].payload).toBe(false);
    });
});

/**
 * Yayın geçişi ölçümü: kimliği TAŞIYAN ama KULLANMAYAN sürüm ile kullanan sürüm yan yana çalışınca.
 * Bulgu: iki kova ayrı sayılır (kimliksiz kova = eski sürüm, kimlikli kova = yeni sürüm). Hiçbiri diğerinin
 * sayacını ezmez ya da silmez; bedeli, geçiş süresince eşiğin (24 sa TTL) iki kovaya bölünmesidir.
 */
describe('yayın geçişi: eski ve yeni sürüm yan yana', () => {
    it('sayaçlar iki kovaya bölünür, birbirini sıfırlamaz; kimliksiz kova eski anahtarda kalır', async () => {
        const ctx = { userId: 'u', integrationId: 'i', integrationName: 'trendyol', threshold: 50 };
        await AuthFailureTracker.increment(ctx, 401, 'x', 'FETCH_ORDERS');
        await AuthFailureTracker.increment(ctx, 401, 'x', 'FETCH_ORDERS');
        await AuthFailureTracker.increment({ ...ctx, settingsId: 's1' }, 401, 'x', 'FETCH_ORDERS');
        expect(store['integration:auth-failures:u:i:FETCH_ORDERS']).toBe('2');
        expect(store['integration:auth-failures:u:i:FETCH_ORDERS:s1']).toBe('1');
        // yeni sürümün başarılı çağrısı yalnız kendi kovasını sıfırlar
        await AuthFailureTracker.reset('u', 'i', 'FETCH_ORDERS', 's1');
        expect(store['integration:auth-failures:u:i:FETCH_ORDERS']).toBe('2');
        expect(store['integration:auth-failures:u:i:FETCH_ORDERS:s1']).toBeUndefined();
    });

    it('önbellek: yeni sürümün kimlikli araması eski sürümün kimliksiz örneğini görmez (bir kez soğuk başlar)', () => {
        const legacy = new FakeIntegration();
        FakeIntegration.addToCache('u9', 'p9', legacy);
        expect(FakeIntegration.getFromCache('u9', 'p9', 's1')).toBeUndefined();
        expect(FakeIntegration.getFromCache('u9', 'p9')).toBe(legacy);
    });
});

describe('IntegrationRequestLogService', () => {
    function setup() {
        const saved: any[] = [];
        class FakeModel {
            id = 'log-1';
            constructor(public data: any) { saved.push(data); }
            async save() { return this; }
        }
        const connection: any = { model: () => FakeModel };
        return { service: new IntegrationRequestLogService(connection), saved };
    }
    const baseOptions = { integrationName: 'trendyol' as any, userId: 'u', method: 'GET', endpoint: 'https://x/y' };

    it('kimlik varsa kayda yazılır', async () => {
        const { service, saved } = setup();
        await service.logRequest({ ...baseOptions, settingsId: 's1' });
        expect(saved[0].settingsId).toBe('s1');
    });

    it('kimlik yoksa alan hiç yazılmaz (eski kayıt şekli)', async () => {
        const { service, saved } = setup();
        await service.logRequest(baseOptions);
        expect('settingsId' in saved[0]).toBe(false);
    });
});
