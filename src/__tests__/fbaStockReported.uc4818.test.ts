import { Subjects, FbaStockReportedPublisher, FBA_STOCK_MAX_ITEMS_PER_EVENT } from '../index';
import { getEventPriority } from '../models/outbox.schema';

describe('UC-4818 FbaStockReported olayı', () => {
    const payload = {
        userId: 'u1', platform: 'Amazon', integrationId: 'i1', marketplaceId: 'A33AVAJ2PDY3EV', snapshotId: 's1',
        readAt: '2026-12-16T00:00:00.000Z', status: 'ok' as const, chunkIndex: 0, totalItems: 1,
        items: [{ sku: 'SKU-1', quantities: { available: 10, inbound: null, reserved: 0, unfulfillable: null, researching: null } }]
    };

    it('yerel stok olayından AYRI bir konuya, null adetleri koruyarak yayınlanır', async () => {
        const published: Array<[string, string]> = [];
        const client = { publish: (subject: string, data: string, cb: (err?: Error) => void) => { published.push([subject, data]); cb(); } };
        await new FbaStockReportedPublisher(client as any).publish(payload);

        expect(published).toHaveLength(1);
        expect(published[0][0]).toBe('fba:stock:reported');
        expect(published[0][0]).not.toBe(Subjects.ProductStockIntegrationUpdated);
        expect(JSON.parse(published[0][1])).toEqual(payload);
    });

    it('entegrasyon verisi önceliğindedir ve tam parça NATS 1 MB sınırının altında kalır', () => {
        expect(getEventPriority(Subjects.FbaStockReported)).toBe(4);
        const item = {
            sku: 'S'.repeat(40), asin: 'B0'.padEnd(10, 'X'), fnSku: 'X'.repeat(10), productName: 'ş'.repeat(500),
            quantities: payload.items[0].quantities, platformUpdatedAt: payload.readAt
        };
        const full = { ...payload, items: Array.from({ length: FBA_STOCK_MAX_ITEMS_PER_EVENT }, () => item) };
        expect(Buffer.byteLength(JSON.stringify(full))).toBeLessThan(1024 * 1024);
    });
});
