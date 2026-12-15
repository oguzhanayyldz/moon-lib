import { FulfilledBy, isMarketplaceFulfilled } from '../fulfilled-by';

describe('isMarketplaceFulfilled (UC-4809)', () => {
    it('yalnız marketplace değerinde true döner', () => {
        expect(isMarketplaceFulfilled({ fulfilledBy: FulfilledBy.Marketplace })).toBe(true);
    });

    it.each([FulfilledBy.Seller, FulfilledBy.Unknown, undefined, null, 'AFN'])('%s → false (eski davranış)', (fulfilledBy) => {
        expect(isMarketplaceFulfilled({ fulfilledBy })).toBe(false);
    });

    it('sipariş yoksa false döner', () => {
        expect(isMarketplaceFulfilled(undefined)).toBe(false);
        expect(isMarketplaceFulfilled(null)).toBe(false);
    });
});
