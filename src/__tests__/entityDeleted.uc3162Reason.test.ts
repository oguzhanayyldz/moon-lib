/**
 * UC-3162 — EntityDeleted öğesindeki isteğe bağlı `reason` (örn. 'refetch') strateji bağlamına ulaşır.
 * Alan yoksa bağlama hiç eklenmez (geri uyum: alanı bilmeyen yayıncı eski davranışla çalışır).
 */
import { BaseModernEntityDeletedListener } from '../events/listeners/BaseModernEntityDeletedListener';
import { EntityDeletedEvent, ENTITY_DELETED_REASON_REFETCH } from '../common';
import { createFakeStan } from '../test/fakes/eventDeliveryHarness';
import { entityDeletionRegistry } from '../services/entityDeletionRegistry';

jest.mock('../services/redisWrapper.service', () => {
    const { InMemoryRedis: Redis } = jest.requireActual('../test/fakes/inMemoryRedis');
    return { redisWrapper: { client: new Redis() } };
});

jest.mock('../services/logger.service', () => ({
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }
}));

const USER_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const ORDER_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';

class TestListener extends BaseModernEntityDeletedListener {
    protected readonly serviceName = 'uc3162test';
    readonly queueGroupName = 'uc3162test-service';
    protected readonly tracer = undefined;
    protected isEntityManagedByService(): boolean { return true; }
    readonly legacyCalls: Array<{ entityId: string; reason?: string }> = [];
    protected async legacyFallback(entity: { entityId: string; reason?: string }): Promise<void> {
        this.legacyCalls.push({ entityId: entity.entityId, reason: entity.reason });
    }
}

const item = (extra: Record<string, unknown> = {}) => ({
    id: ORDER_ID, entity: 'uc3162order', timestamp: new Date().toISOString(), userId: USER_ID, ...extra
});

describe('UC-3162 EntityDeleted reason', () => {
    let executeSpy: jest.SpyInstance;

    beforeEach(() => {
        jest.spyOn(entityDeletionRegistry, 'resolve').mockReturnValue({ serviceName: 'uc3162test' } as any);
        executeSpy = jest.spyOn(entityDeletionRegistry, 'execute').mockResolvedValue({
            success: true, deletedEntities: [], affectedServices: []
        } as any);
    });

    afterEach(() => jest.restoreAllMocks());

    it("reason: 'refetch' strateji bağlamına geçer", async () => {
        const listener = new TestListener(createFakeStan() as any);
        await listener.processEvent({ entity: 'uc3162order', list: [item({ reason: ENTITY_DELETED_REASON_REFETCH })] } as EntityDeletedEvent['data']);

        expect(executeSpy).toHaveBeenCalledTimes(1);
        expect(executeSpy.mock.calls[0][0]).toMatchObject({ entityId: ORDER_ID, reason: 'refetch' });
    });

    it('reason yoksa bağlama alan eklenmez (eski davranış)', async () => {
        const listener = new TestListener(createFakeStan() as any);
        await listener.processEvent({ entity: 'uc3162order', list: [item()] } as EntityDeletedEvent['data']);

        expect(executeSpy).toHaveBeenCalledTimes(1);
        expect(Object.prototype.hasOwnProperty.call(executeSpy.mock.calls[0][0], 'reason')).toBe(false);
    });

    it('R2: strateji yoksa legacyFallback reason\'ı alır', async () => {
        (entityDeletionRegistry.resolve as jest.Mock).mockReturnValue(undefined);
        const listener = new TestListener(createFakeStan() as any);
        await listener.processEvent({ entity: 'uc3162order', list: [item({ reason: ENTITY_DELETED_REASON_REFETCH })] } as EntityDeletedEvent['data']);

        expect(listener.legacyCalls).toEqual([{ entityId: ORDER_ID, reason: 'refetch' }]);
    });
});
