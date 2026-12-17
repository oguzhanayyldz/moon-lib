import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createBaseSchema } from '../models/base/base.schema';
import { createOutboxModel } from '../models/outbox.schema';
import { OptimisticLockingUtil } from '../utils/optimisticLocking.util';
import { resolveParentEntity } from '../utils/versionEventOutbox.util';
import { EntityType, ServiceName } from '../common/types/entity.types';
import { Subjects } from '../common/events/subjects';

/**
 * UC-3922 — açık EntityVersionUpdated (EVU) yolları (`publishVersionEvent`, `updateWithRetry`,
 * `applyVersionedUpdate`) post('save') kancasıyla AYNI kuralla `parentEntity` yazar:
 * `parentField && parentEntityType && doc[parentField]`. `parentField` tanımsız modelde alan YOKTUR.
 * Gerçek Mongo (replica set) + gerçek Outbox modeli.
 */
jest.setTimeout(120000);

interface ChildAttrs { user?: string; order?: mongoose.Types.ObjectId; qty?: number }
type ChildDoc = mongoose.Document & ChildAttrs & { version: number };

describe('EVU parentEntity — açık yayın yolları (UC-3922)', () => {
    let rs: MongoMemoryReplSet;
    let conn: mongoose.Connection;
    let Child: mongoose.Model<ChildDoc>;
    let Flat: mongoose.Model<ChildDoc>;
    let NoType: mongoose.Model<ChildDoc>;
    let Outbox: ReturnType<typeof createOutboxModel>;
    const orderId = new mongoose.Types.ObjectId();

    beforeAll(async () => {
        rs = await MongoMemoryReplSet.create({
            binary: { version: '6.0.4' },
            replSet: { count: 1, storageEngine: 'wiredTiger' }
        });
        conn = await mongoose.createConnection(rs.getUri()).asPromise();
        Outbox = createOutboxModel(conn);

        // Model adı 'OrderCargo' ↔ entityType 'order-cargo': util config'i modelName ile eşler (alt varlık, parentField: 'order')
        Child = conn.model<ChildDoc>('OrderCargo', createBaseSchema(
            { user: String, order: mongoose.Schema.Types.ObjectId, qty: Number },
            {
                enableVersionTracking: true,
                versionTrackingConfig: {
                    entityType: EntityType.OrderCargo,
                    serviceName: ServiceName.Orders,
                    parentField: 'order',
                    parentEntityType: EntityType.Order
                }
            }
        ));
        // parentField tanımsız (üst varlık): alan hiç olmamalı
        Flat = conn.model<ChildDoc>('Product', createBaseSchema(
            { user: String, order: mongoose.Schema.Types.ObjectId, qty: Number },
            {
                enableVersionTracking: true,
                versionTrackingConfig: { entityType: EntityType.Product, serviceName: ServiceName.Products }
            }
        ));
        // parentField VAR ama parentEntityType YOK (UC-5223 B2): kural `parentField && parentEntityType && ...`
        // parentEntityType okunmazsa entityType'sız bir parentEntity yazılırdı
        NoType = conn.model<ChildDoc>('Shipment', createBaseSchema(
            { user: String, order: mongoose.Schema.Types.ObjectId, qty: Number },
            {
                enableVersionTracking: true,
                versionTrackingConfig: {
                    entityType: EntityType.Shipment,
                    serviceName: ServiceName.Shipment,
                    parentField: 'order'
                }
            }
        ));
        await Promise.all([Child.createCollection(), Flat.createCollection(), NoType.createCollection(), Outbox.createCollection()]);
    });

    afterAll(async () => {
        await conn.close();
        await rs.stop();
    });

    beforeEach(async () => {
        await Promise.all([Child.deleteMany({}), Flat.deleteMany({}), NoType.deleteMany({}), Outbox.deleteMany({})]);
    });

    /** create'in post('save') EVU'su sayıma girmesin */
    const seed = async (Model: mongoose.Model<ChildDoc>, order: mongoose.Types.ObjectId | null = orderId): Promise<string> => {
        const doc = await Model.create({ user: new mongoose.Types.ObjectId().toHexString(), order: order ?? undefined, qty: 1 });
        await Outbox.deleteMany({});
        return doc.id;
    };

    const payloads = async (id: string): Promise<any[]> =>
        (await Outbox.find({ eventType: Subjects.EntityVersionUpdated, 'payload.entityId': id }).lean())
            .map((row: any) => row.payload);

    it('post(save) kancası parentEntity yazar (referans davranış)', async () => {
        const doc = await Child.create({ user: 'u1', order: orderId, qty: 1 });
        const [payload] = await payloads(doc.id);
        expect(payload.parentEntity).toEqual({ entityType: EntityType.Order, entityId: orderId.toString() });
    });

    it('publishVersionEvent: parentField tanımlı modelde parentEntity post(save) ile AYNI biçimde yazılır', async () => {
        const id = await seed(Child);
        const post = await Child.findOneAndUpdate({ _id: id }, { $inc: { version: 1 } }, { new: true });

        expect(await OptimisticLockingUtil.publishVersionEvent(Child, post)).toBe(true);

        const [payload] = await payloads(id);
        expect(payload.parentEntity).toEqual({ entityType: EntityType.Order, entityId: orderId.toString() });
    });

    it('updateWithRetry: parentEntity yazılır', async () => {
        const id = await seed(Child);
        await OptimisticLockingUtil.updateWithRetry(Child, id, { $set: { qty: 2, version: 1 } });

        const [payload] = await payloads(id);
        expect(payload.parentEntity).toEqual({ entityType: EntityType.Order, entityId: orderId.toString() });
    });

    it('updateMetadataWithRetry: sürümlü güncellemede alt varlık EVU\'sunda parentEntity yazılır (UC-5223 B2)', async () => {
        const id = await seed(Child);
        await OptimisticLockingUtil.updateMetadataWithRetry(Child, id, { $set: { qty: 2, version: 1 } });

        const all = await payloads(id);
        expect(all).toHaveLength(1);
        expect(all[0].metadata.source).toBe('updateWithRetry');
        expect(all[0].parentEntity).toEqual({ entityType: EntityType.Order, entityId: orderId.toString() });
    });

    it('updateMetadataWithRetry: parentField tanımsız modelde parentEntity alanı YOK (UC-5223 B2)', async () => {
        const id = await seed(Flat);
        await OptimisticLockingUtil.updateMetadataWithRetry(Flat, id, { $set: { qty: 2, version: 1 } });

        const all = await payloads(id);
        expect(all).toHaveLength(1);
        expect(all[0]).not.toHaveProperty('parentEntity');
    });

    it('parentEntityType tanımsızsa (parentField dolu olsa da) parentEntity yazılmaz: post(save), publishVersionEvent, updateWithRetry, updateMetadataWithRetry (UC-5223 B2)', async () => {
        // post(save) yolu
        const created = await NoType.create({ user: 'u1', order: orderId, qty: 1 });
        const [createdPayload] = await payloads(created.id);
        expect(createdPayload).toBeDefined();
        expect(createdPayload).not.toHaveProperty('parentEntity');

        // açık yollar
        const id = await seed(NoType);
        const post = await NoType.findOneAndUpdate({ _id: id }, { $inc: { version: 1 } }, { new: true });
        await OptimisticLockingUtil.publishVersionEvent(NoType, post);
        await OptimisticLockingUtil.updateWithRetry(NoType, id, { $set: { qty: 2, version: 2 } });
        await OptimisticLockingUtil.updateMetadataWithRetry(NoType, id, { $set: { qty: 3, version: 3 } });

        const all = await payloads(id);
        expect(all.length).toBeGreaterThanOrEqual(3);
        for (const payload of all) expect(payload).not.toHaveProperty('parentEntity');
    });

    it('applyVersionedUpdate: parentEntity yazılır', async () => {
        const id = await seed(Child);
        const result = await OptimisticLockingUtil.applyVersionedUpdate(Child, id, 1, { qty: 5 });
        expect(result.outcome).toBe('applied');

        const [payload] = await payloads(id);
        expect(payload.parentEntity).toEqual({ entityType: EntityType.Order, entityId: orderId.toString() });
    });

    it('parent alanı boşsa parentEntity yazılmaz (post(save) ile aynı: doc[parentField] yok)', async () => {
        const id = await seed(Child, null);
        const post = await Child.findOneAndUpdate({ _id: id }, { $inc: { version: 1 } }, { new: true });

        await OptimisticLockingUtil.publishVersionEvent(Child, post);

        const [payload] = await payloads(id);
        expect(payload).toBeDefined();
        expect(payload).not.toHaveProperty('parentEntity');
    });

    it('parentField tanımsız modelde parentEntity alanı YOK (publishVersionEvent ve updateWithRetry)', async () => {
        const id = await seed(Flat);
        const post = await Flat.findOneAndUpdate({ _id: id }, { $inc: { version: 1 } }, { new: true });
        await OptimisticLockingUtil.publishVersionEvent(Flat, post);
        await OptimisticLockingUtil.updateWithRetry(Flat, id, { $set: { qty: 3, version: 2 } });

        const all = await payloads(id);
        expect(all.length).toBeGreaterThan(0);
        for (const payload of all) expect(payload).not.toHaveProperty('parentEntity');
    });

    describe('resolveParentEntity (ortak kural)', () => {
        const cfg = { parentField: 'order', parentEntityType: EntityType.Order };
        it('ObjectId alanını dizeye çevirir', () => {
            expect(resolveParentEntity(cfg, { order: orderId })).toEqual({ entityType: EntityType.Order, entityId: orderId.toString() });
        });
        it('config ya da alan eksikse undefined', () => {
            expect(resolveParentEntity({}, { order: orderId })).toBeUndefined();
            expect(resolveParentEntity({ parentField: 'order' }, { order: orderId })).toBeUndefined();
            expect(resolveParentEntity(cfg, {})).toBeUndefined();
            expect(resolveParentEntity(cfg, null)).toBeUndefined();
        });
    });
});
