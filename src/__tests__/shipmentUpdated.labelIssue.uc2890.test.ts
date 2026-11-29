import { ShipmentUpdated, ShipmentUpdatedEvent, Subjects } from '../index';

// UC-2890: ShipmentUpdated etiket sorunu bayraklarını (additive, opsiyonel) taşır
describe('ShipmentUpdated labelFallback/labelError (UC-2890)', () => {
    it('alanlar opsiyoneldir: eski yük derlenir', () => {
        const legacy: ShipmentUpdated = { id: 's1', version: 1, order: 'o1' };
        expect(legacy.labelFallback).toBeUndefined();
        expect(legacy.labelError).toBeUndefined();
    });

    it('bayraklar olay yükünde taşınır', () => {
        const ev: ShipmentUpdatedEvent = {
            subject: Subjects.ShipmentUpdated,
            data: { userId: 'u1', list: [{ id: 's1', version: 2, order: 'o1', labelFallback: true, labelError: 'ALREADY_PRINTED' }] }
        };
        expect(ev.data.list[0].labelFallback).toBe(true);
        expect(ev.data.list[0].labelError).toBe('ALREADY_PRINTED');
    });
});
