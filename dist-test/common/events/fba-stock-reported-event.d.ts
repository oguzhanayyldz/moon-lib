import { Subjects } from "./subjects";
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
export declare const FBA_STOCK_MAX_ITEMS_PER_EVENT = 500;
export interface FbaStockQuantities {
    /** Satilabilir (fulfillableQuantity) */
    available: number | null;
    /** Yolda: hazirlanan + gonderilen + kabul edilen */
    inbound: number | null;
    /** Rezerve (totalReservedQuantity) */
    reserved: number | null;
    /** Satilamaz / hasarli (totalUnfulfillableQuantity) */
    unfulfillable: number | null;
    /** Incelemede (totalResearchingQuantity) */
    researching: number | null;
}
export interface FbaStockItem {
    sku: string;
    asin?: string;
    fnSku?: string;
    productName?: string;
    quantities: FbaStockQuantities;
    /** Amazon'un satiri son guncelledigi an (ISO) */
    platformUpdatedAt?: string;
}
/** unauthorized = yetki/rol eksik (401/403); unavailable = gecici hata ya da beklenmeyen yanit */
export type FbaStockFailureReason = 'unauthorized' | 'unavailable';
export interface FbaStockReportedEvent {
    subject: Subjects.FbaStockReported;
    data: {
        userId: string;
        /** ResourceName degeri ('Amazon') */
        platform: string;
        /** Moon Integration id'si */
        integrationId: string;
        marketplaceId: string;
        /** Bu okumanin kimligi; ayni okumanin butun parcalarinda aynidir */
        snapshotId: string;
        /** Okumanin basladigi an (ISO); eski okuma yeniyi ezemez */
        readAt: string;
        status: 'ok' | 'failed';
        failureReason?: FbaStockFailureReason;
        chunkIndex: number;
        /** Okumadaki toplam tekil SKU sayisi (butun parcalar) */
        totalItems: number;
        items: FbaStockItem[];
    };
}
//# sourceMappingURL=fba-stock-reported-event.d.ts.map