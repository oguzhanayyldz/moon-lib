import { FulfilledBy, isFulfillmentUnconfirmed } from '../fulfilled-by';

describe('isFulfillmentUnconfirmed (UC-4931)', () => {
    it('gönderen bilinmiyor ve onay yoksa true döner', () => {
        expect(isFulfillmentUnconfirmed({ fulfilledBy: FulfilledBy.Unknown })).toBe(true);
        expect(isFulfillmentUnconfirmed({ fulfilledBy: FulfilledBy.Unknown, fulfillmentConfirmedAt: null })).toBe(true);
    });

    it('onaylanmış bilinmeyen sipariş false döner (akış sürer)', () => {
        expect(isFulfillmentUnconfirmed({ fulfilledBy: FulfilledBy.Unknown, fulfillmentConfirmedAt: new Date() })).toBe(false);
        expect(isFulfillmentUnconfirmed({ fulfilledBy: FulfilledBy.Unknown, fulfillmentConfirmedAt: '2026-12-16T00:00:00.000Z' })).toBe(false);
    });

    // Boş alan (Amazon dışı ve eski sipariş), satıcı ve pazaryeri: davranış değişmez
    it.each([FulfilledBy.Seller, FulfilledBy.Marketplace, undefined, null, '', 'AFN'])('%s → false', (fulfilledBy) => {
        expect(isFulfillmentUnconfirmed({ fulfilledBy })).toBe(false);
    });

    it('sipariş yoksa false döner', () => {
        expect(isFulfillmentUnconfirmed(undefined)).toBe(false);
        expect(isFulfillmentUnconfirmed(null)).toBe(false);
    });
});
