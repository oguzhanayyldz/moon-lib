"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isMarketplaceFulfilled = exports.FulfilledBy = void 0;
/**
 * Siparişi müşteriye KİM gönderiyor (UC-4809). İsteğe bağlı ve additive: alanı göndermeyen platformda boş kalır,
 * boş ve `Unknown` siparişte tüketici bugünkü gibi davranır (satıcı gönderiyor sayılır).
 *
 * Değer sipariş orders'ta OLUŞURKEN yazılır, sonradan değişmez: `Marketplace` siparişine hiç rezerv kurulmadığı
 * varsayımı (stok bırakma ve iade yolları) buna dayanır. Statü olayı bu alanı bilerek taşımaz.
 */
var FulfilledBy;
(function (FulfilledBy) {
    /** Satıcı kendi deposundan gönderir (Amazon MFN / MERCHANT) */
    FulfilledBy["Seller"] = "seller";
    /** Pazaryeri kendi deposundan gönderir (Amazon FBA: AFN / AMAZON) — yerel stok, toplama ve kargoya girmez */
    FulfilledBy["Marketplace"] = "marketplace";
    /** Platform değeri tanınmadı ya da gelmedi; yayıncı uyarı yazar */
    FulfilledBy["Unknown"] = "unknown";
})(FulfilledBy || (exports.FulfilledBy = FulfilledBy = {}));
/** Sipariş pazaryerinin deposundan mı gönderiliyor. Boş ve bilinmeyen değer `false`. */
const isMarketplaceFulfilled = (order) => (order === null || order === void 0 ? void 0 : order.fulfilledBy) === FulfilledBy.Marketplace;
exports.isMarketplaceFulfilled = isMarketplaceFulfilled;
//# sourceMappingURL=fulfilled-by.js.map