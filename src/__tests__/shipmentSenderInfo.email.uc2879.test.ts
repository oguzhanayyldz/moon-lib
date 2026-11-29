import { ShipmentSenderInfo, ShipmentSettings } from '../common/events/user-integration-settings-event';

// UC-2879: ShipmentSenderInfo.email? additive alan — tip düzeyinde derleme sözleşmesi (ts-jest tip denetimi).
describe('ShipmentSenderInfo.email (UC-2879)', () => {
    it('email opsiyoneldir: eski biçim (email yok) hâlâ geçerli', () => {
        const legacy: ShipmentSenderInfo = { name: 'Mağaza', address: 'Adres', phone: '5550000000' };
        expect(legacy.email).toBeUndefined();
    });

    it('email alanı taşınır', () => {
        const info: ShipmentSenderInfo = { name: 'Mağaza', email: 'magaza@example.com' };
        const settings: Pick<ShipmentSettings, 'senderInfo'> = { senderInfo: info };
        expect(settings.senderInfo?.email).toBe('magaza@example.com');
    });
});
