"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isFulfillmentUnconfirmed = exports.isMarketplaceFulfilled = exports.FulfilledBy = void 0;
/**
 * Siparişi müşteriye KİM gönderiyor (UC-4809). İsteğe bağlı ve additive: alanı göndermeyen platformda boş kalır,
 * boş siparişte tüketici bugünkü gibi davranır (satıcı gönderiyor sayılır). `Unknown` siparişte stok bugünkü gibi ayrılır,
 * ama kullanıcı onaylayana kadar otomatik gönderi ve toplama durur (UC-4931, `isFulfillmentUnconfirmed`).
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
/**
 * UC-4931 (K-576093 = A): gönderen bilinmiyor ve kullanıcı henüz «ben gönderiyorum» demedi. Bu siparişte otomatik gönderi,
 * kargo komutu, iş paketi ve paketleme BAŞLAMAZ; stok rezervi bugünkü gibi kurulur (fazla satış olmasın).
 * Boş alanlı (Amazon dışı ve eski) siparişte ve `seller`/`marketplace`'te her zaman `false`: davranış değişmez.
 */
const isFulfillmentUnconfirmed = (order) => (order === null || order === void 0 ? void 0 : order.fulfilledBy) === FulfilledBy.Unknown && !(order === null || order === void 0 ? void 0 : order.fulfillmentConfirmedAt);
exports.isFulfillmentUnconfirmed = isFulfillmentUnconfirmed;
//# sourceMappingURL=fulfilled-by.js.map