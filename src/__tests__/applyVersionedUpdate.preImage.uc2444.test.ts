import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createBaseSchema } from '../models/base/base.schema';
import { createOutboxModel } from '../models/outbox.schema';
import { OptimisticLockingUtil } from '../utils/optimisticLocking.util';
import { EntityType, ServiceName } from '../common/types/entity.types';
import { Subjects } from '../common/events/subjects';

/**
 * UC-2444 — `applyVersionedUpdate` isteğe bağlı CAS ön görüntüsü (`returnPreImage`).
 *
 * inventory ProductUpdated barkod yayımı (UC-2440 B1 / UC-2449 F1): toplu olayda iki olay aynı ürünü işlerse
 * ikinci olay, birincinin yazdığı ARA barkodu bilemiyor; CAS'tan önceki ayrı okuma bunu yakalayamayan bir sıra var.
 * Ön görüntü CAS'ın kendisinden (aynı atomik işlemden) gelir: CAS'ın ezdiği değer kesin olarak bilinir.
 *
 * Geriye uyum: seçenek verilmezse davranış ve dönüş BİREBİR aynı (`before` alanı yok).
 */
jest.setTimeout(60000);

// Yeni 6. parametre: eski imzayla derlenen sürümde de davranış ölçülsün diye tipsiz çağrılır
const applyVersioned = (...args: any[]): Promise<any> => (OptimisticLockingUtil as any).applyVersionedUpdate(...args);

interface ProbeAttrs { user?: string; barcode?: string }
type ProbeDoc = mongoose.Document & ProbeAttrs & { version: number };

describe('UC-2444 applyVersionedUpdate ön görüntü', () => {
    let mongo: MongoMemoryServer;
    let conn: mongoose.Connection;
    let Tracked: mongoose.Model<ProbeDoc>;
    let Outbox: ReturnType<typeof createOutboxModel>;

    beforeAll(async () => {
        mongo = await MongoMemoryServer.create({ binary: { version: '6.0.4' } });
        conn = await mongoose.createConnection(mongo.getUri()).asPromise();
        Outbox = createOutboxModel(conn);
        Tracked = conn.model<ProbeDoc>('Product', createBaseSchema(
            { user: String, barcode: String },
            { enableVersionTracking: true, versionTrackingConfig: { entityType: EntityType.Product, serviceName: ServiceName.Products } }
        ));
    });

    afterAll(async () => {
        await conn.close();
        await mongo.stop();
    });

    beforeEach(async () => {
        await Promise.all([Tracked.deleteMany({}), Outbox.deleteMany({})]);
    });

    const seed = async (barcode: string, version: number): Promise<string> => {
        const doc = await Tracked.create({ user: new mongoose.Types.ObjectId().toHexString(), barcode });
        await Tracked.collection.updateOne({ _id: doc._id }, { $set: { version } });
        await Outbox.deleteMany({});
        return doc.id;
    };

    it('applied: before = CAS\'ın ezdiği belge, doc = yazılmış belge, tek EVU', async () => {
        const id = await seed('ARA-B1', 2);

        const r: any = await applyVersioned(Tracked, id, 3, { barcode: 'SON-B2' }, 'probe', { returnPreImage: true });

        expect(r.outcome).toBe('applied');
        expect(r.before?.barcode).toBe('ARA-B1');
        expect(r.before?.version).toBe(2);
        expect(r.doc?.barcode).toBe('SON-B2');
        expect(r.doc?.version).toBe(3);
        const evus = await Outbox.find({ eventType: Subjects.EntityVersionUpdated, 'payload.entityId': id }).lean();
        expect(evus.map((e: any) => e.payload.version)).toEqual([3]);
    });

    it('stale ve missing: before null', async () => {
        const id = await seed('B9', 5);
        const stale: any = await applyVersioned(Tracked, id, 4, { barcode: 'X' }, 'probe', { returnPreImage: true });
        expect(stale).toEqual({ outcome: 'stale', doc: null, before: null });
        expect((await Tracked.findById(id).lean())!.barcode).toBe('B9');

        const missing: any = await applyVersioned(
            Tracked, new mongoose.Types.ObjectId().toHexString(), 1, { barcode: 'X' }, 'probe', { returnPreImage: true }
        );
        expect(missing).toEqual({ outcome: 'missing', doc: null, before: null });
    });

    it('seçeneksiz çağrı değişmedi: before alanı yok, doc yazılmış belge', async () => {
        const id = await seed('B1', 1);
        const r: any = await applyVersioned(Tracked, id, 2, { barcode: 'B2' });
        expect(r.outcome).toBe('applied');
        expect('before' in r).toBe(false);
        expect(r.doc.barcode).toBe('B2');
    });
});
