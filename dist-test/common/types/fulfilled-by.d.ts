/**
 * Siparişi müşteriye KİM gönderiyor (UC-4809). İsteğe bağlı ve additive: alanı göndermeyen platformda boş kalır,
 * boş ve `Unknown` siparişte tüketici bugünkü gibi davranır (satıcı gönderiyor sayılır).
 *
 * Değer sipariş orders'ta OLUŞURKEN yazılır, sonradan değişmez: `Marketplace` siparişine hiç rezerv kurulmadığı
 * varsayımı (stok bırakma ve iade yolları) buna dayanır. Statü olayı bu alanı bilerek taşımaz.
 */
export declare enum FulfilledBy {
    /** Satıcı kendi deposundan gönderir (Amazon MFN / MERCHANT) */
    Seller = "seller",
    /** Pazaryeri kendi deposundan gönderir (Amazon FBA: AFN / AMAZON) — yerel stok, toplama ve kargoya girmez */
    Marketplace = "marketplace",
    /** Platform değeri tanınmadı ya da gelmedi; yayıncı uyarı yazar */
    Unknown = "unknown"
}
/** Sipariş pazaryerinin deposundan mı gönderiliyor. Boş ve bilinmeyen değer `false`. */
export declare const isMarketplaceFulfilled: (order: {
    fulfilledBy?: string | null;
} | null | undefined) => boolean;
//# sourceMappingURL=fulfilled-by.d.ts.map