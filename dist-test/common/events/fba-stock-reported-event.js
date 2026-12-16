"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FBA_STOCK_MAX_ITEMS_PER_EVENT = void 0;
/**
 * Amazon deposundaki (FBA) stok okundu (UC-4818).
 *
 * Yayinlayan: amazon entegrasyonu (`fetchFbaStocks`). Dinleyen: inventory (salt okunur "Amazon FBA" deposu).
 *
 * NEDEN AYRI EVENT: FBA adedi kullanicinin kendi rafinda DEGILDIR. `ProductStockIntegrationUpdated`
 * ile tasinsaydi (yeni bir bayrakla bile) bayragi bilmeyen eski inventory surumu adedi yerel rafa yazar,
 * urun diger pazaryerlerinde ikinci kez satilirdi. Bu olayi hicbir stok toplami TUKETMEZ.
 *
 * SOZLESME:
 * - Bir okuma (`snapshotId`) en fazla `FBA_STOCK_MAX_ITEMS_PER_EVENT` satirlik parcalara bolunur. Sira garanti
 *   degildir; tuketici `totalItems` satirin tamami yazilinca okumayi "tamamlandi" sayar.
 * - Adet alani `null` = Amazon bu degeri VERMEDI. 0 DEGILDIR; tuketici 0 yazmaz.
 * - `status: 'failed'` → okuma yapilamadi; `items` bostur, eski adetler korunur.
 */
exports.FBA_STOCK_MAX_ITEMS_PER_EVENT = 500;
//# sourceMappingURL=fba-stock-reported-event.js.map