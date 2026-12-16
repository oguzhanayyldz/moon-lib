/**
 * Siparişi müşteriye KİM gönderiyor (UC-4809). İsteğe bağlı ve additive: alanı göndermeyen platformda boş kalır,
 * boş siparişte tüketici bugünkü gibi davranır (satıcı gönderiyor sayılır). `Unknown` siparişte stok bugünkü gibi ayrılır,
 * ama kullanıcı onaylayana kadar otomatik gönderi ve toplama durur (UC-4931, `isFulfillmentUnconfirmed`).
 *
 * Değer sipariş orders'ta OLUŞURKEN yazılır, sonradan değişmez: `Marketplace` siparişine hiç rezerv kurulmadığı
 * varsayımı (stok bırakma ve iade yolları) buna dayanır. Statü olayı bu alanı bilerek taşımaz.
 */
export enum FulfilledBy {
    /** Satıcı kendi deposundan gönderir (Amazon MFN / MERCHANT) */
    Seller = 'seller',
    /** Pazaryeri kendi deposundan gönderir (Amazon FBA: AFN / AMAZON) — yerel stok, toplama ve kargoya girmez */
    Marketplace = 'marketplace',
    /** Platform değeri tanınmadı ya da gelmedi; yayıncı uyarı yazar */
    Unknown = 'unknown'
}

/** Sipariş pazaryerinin deposundan mı gönderiliyor. Boş ve bilinmeyen değer `false`. */
export const isMarketplaceFulfilled = (order: { fulfilledBy?: string | null } | null | undefined): boolean =>
    order?.fulfilledBy === FulfilledBy.Marketplace;

/**
 * UC-4931 (K-576093 = A): gönderen bilinmiyor ve kullanıcı henüz «ben gönderiyorum» demedi. Bu siparişte otomatik gönderi,
 * kargo komutu, iş paketi ve paketleme BAŞLAMAZ; stok rezervi bugünkü gibi kurulur (fazla satış olmasın).
 * Boş alanlı (Amazon dışı ve eski) siparişte ve `seller`/`marketplace`'te her zaman `false`: davranış değişmez.
 */
export const isFulfillmentUnconfirmed = (
    order: { fulfilledBy?: string | null; fulfillmentConfirmedAt?: Date | string | null } | null | undefined
): boolean => order?.fulfilledBy === FulfilledBy.Unknown && !order?.fulfillmentConfirmedAt;
