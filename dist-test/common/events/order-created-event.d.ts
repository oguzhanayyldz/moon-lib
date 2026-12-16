import { CurrencyCode } from "../types/currency-code";
import { ResourceName } from "../types/resourceName";
import { CostSource } from "../types/cost-source";
import { FulfilledBy } from "../types/fulfilled-by";
import { AmountContract } from "../types/amount-contract";
import { Subjects } from "./subjects";
import { OrderStatus } from "./types/order-status";
import { OrderStatus2 } from "./types/order-status2";
import { OrderType } from "./types/order-type";
import { PaymentType } from "./types/payment-type";
import { ReturnStatus } from "./types/return-status";
export interface OrderCreatedEvent {
    subject: Subjects.OrderCreated;
    data: {
        list: OrderCreated[];
    };
}
export interface OrderCreated {
    id: string;
    uuid: string;
    user: string;
    version: number;
    customer?: {
        id: string;
        uuid: string;
        version: number;
        name: string;
        surname: string;
        code?: string;
        email: string;
        gender?: string;
        disctrict?: string;
        country?: string;
        postalCode?: string;
        identityNumber?: string;
        taxNumber?: string;
        taxOffice?: string;
        fields?: Record<string, any>;
    };
    payment?: {
        id: string;
        uuid: string;
        version: number;
        bankName?: string;
        bankCode?: string;
        paymentCode?: string;
        paymentType?: PaymentType;
        date?: Date;
        fields?: Record<string, any>;
    };
    orderCargo?: {
        id: string;
        uuid: string;
        version: number;
        name: string;
        shippingNumber?: string;
        trackingNumber?: string;
        printLink?: string;
        trackingLink?: string;
        senderNumber?: string;
        sentDate?: Date;
        shippedDate?: Date;
        deliveredDate?: Date;
        deliveryStatus?: string;
        fields?: Record<string, any>;
    };
    billingAddress: {
        id: string;
        uuid: string;
        version: number;
        name: string;
        surname: string;
        country: string;
        city: string;
        district?: string;
        addressLine1: string;
        addressLine2?: string;
        postalCode?: string;
        phone?: string;
        email?: string;
        identityNumber?: string;
        taxNumber?: string;
        taxOffice?: string;
        companyName?: string;
        fields?: Record<string, any>;
    };
    shippingAddress: {
        id: string;
        uuid: string;
        version: number;
        name: string;
        surname: string;
        country: string;
        city: string;
        district?: string;
        addressLine1: string;
        addressLine2?: string;
        postalCode?: string;
        phone?: string;
        email?: string;
        identityNumber?: string;
        taxNumber?: string;
        taxOffice?: string;
        companyName?: string;
        fields?: Record<string, any>;
    };
    purchaseNumber: string;
    platformNumber: string;
    platform: ResourceName;
    docSerial?: string;
    type?: OrderType;
    status?: OrderStatus;
    status2?: OrderStatus2;
    total: number;
    totalWithOutTax?: number;
    taxTotal?: number;
    costTotal?: number;
    commissionTotal?: number;
    /**
     * Siparisin komisyonu KESINLESTI mi (opsiyonel, additive — UC-1688). true: komisyonlu ana
     * kalemlerin TAMAMI pazaryerinin verdigi kesin tutarla (`CostSource.Marketplace`) yazili.
     * Yoksa tuketici "bilinmiyor" sayar; sozlesme kirilmaz.
     */
    commissionSettled?: boolean;
    discountTotal?: number;
    /**
     * Tutar sozlesmesi isareti (v2). VARSA kalem `discountTotal` muhasebe indirimidir, siparis
     * `discountTotal` = Σ kalem ve `total` = Σ(adet × price − discountTotal) + kargo. YOKSA kayit v1'dir
     * (eski kurallar). Opsiyonel, additive: alani okumayan tuketici eski davranisla calisir.
     */
    amountContract?: AmountContract;
    invoiceTotal?: number;
    creditTotal?: number;
    shippingTotal?: number;
    /**
     * Siparisin KARGO MALIYETI — bize kargo firmasinin faturaladigi tutar (issue #638 Faz 2).
     * `shippingTotal` ile KARISTIRILMAMALI: o, musteriden TAHSIL EDILEN kargo bedelidir (gelir);
     * bu ise gider. Kar hesabinda ikisi ayri isaretle girer.
     * Kaynak manuel/parametrik: kargo firmasi API'lerinde ucret alani yok (bkz. issue #638 Risk 1).
     * Girilmemisse `undefined` kalir — kar panosu bunu "kargo haric" olarak isaretler.
     */
    cargoCost?: number;
    /**
     * Taban para birimine (TRY) kur — UC-1948. `1 birim currency = fxRateToBase TRY`; siparis tarihli TCMB doviz alis kuru.
     * Opsiyonel, additive: TRY siparis ve kur alinamayan siparis tasimaz (tuketici "kur yok" sayar, rakam uydurmaz).
     */
    fxRateToBase?: number;
    /** Kurun kaynagi (orn. 'TCMB_DOVIZ_ALIS') — UC-1948 */
    fxRateSource?: string;
    /** Kurun GECERLI oldugu TCMB gunu (siparis gunu hafta sonu/tatilse onceki is gunu) — UC-1948 */
    fxRateDate?: Date;
    shippingTaxRate?: number;
    note?: string;
    date: Date;
    dueDate?: Date;
    /** UC-1537: siparişin iptal kategorisine ilk giriş anı (orders yazar, bir kez; eski kayıtlarda yok) */
    cancelledAt?: Date;
    /** UC-1537: siparişin iade kategorisine ilk giriş anı (orders yazar, bir kez; eski kayıtlarda yok) */
    returnedAt?: Date;
    /** UC-4809: siparişi kim gönderiyor; `marketplace` ise yerel stok, toplama ve kargoya girmez. Boşsa eski davranış */
    fulfilledBy?: FulfilledBy;
    /**
     * UC-4931: `unknown` siparişte kullanıcının «ben gönderiyorum» onayı. Yoksa otomatik gönderi, iş paketi ve paketleme
     * durur (`isFulfillmentUnconfirmed`). Onay `fulfilledBy`'ı EZMEZ, geri alınmaz; orders yazar, kopyalar taşır.
     */
    fulfillmentConfirmedAt?: Date;
    /** UC-4931: onaylayan kişinin kullanıcı kimliği (alt kullanıcıda kendi kimliği) */
    fulfillmentConfirmedBy?: string;
    /** UC-4842: siparişin geldiği mağaza bağlantısı (`UserIntegrationSettings` kimliği). Boşsa bilinmiyor (eski kayıt, elle sipariş) */
    settingsId?: string;
    /**
     * UC-4842: sipariş tekil anahtarına giren bağlantı kimliği. Yalnız EK mağaza bağlantısından doğan siparişte dolu, doğuştan sonra
     * değişmez. Kopya anahtarı aynı formülle üretsin ve aynı numaralı siparişleri mağazaya göre ayırsın diye taşınır.
     */
    keySettingsId?: string;
    currency: CurrencyCode;
    uniqueCode?: string | null;
    orderProducts?: OrderProductCretedEvent[];
    fields?: Record<string, any>;
    /**
     * UC-3162: sipariş "Tekrar Çek" ile silinip yeniden yaratıldı (isteğe bağlı, additive). invoice/shipment dışarı gitmiş
     * (ERP/kargo) belgeyi yeni sipariş id'sine devreder ve bu siparişte otomatik fatura/gönderi otomasyonunu atlar.
     * Alanı okumayan tüketici eski davranışla çalışır.
     */
    refetch?: boolean;
}
export interface OrderProductCretedEvent {
    id: string;
    uuid: string;
    version: number;
    product?: string;
    combination?: string;
    packageProduct?: string;
    quantity: number;
    exQuantity?: number;
    name: string;
    sku: string;
    barcode: string;
    code?: string;
    price: number;
    priceWithoutTax: number;
    taxPrice: number;
    tax: number;
    priceTotal: number;
    taxTotal: number;
    discount?: number;
    discountTotal?: number;
    commissionPrice?: number;
    commissionTotal?: number;
    costPrice?: number;
    costTotal?: number;
    /**
     * Maliyetin KAYNAGI ve SIRA NUMARASI (opsiyonel, additive — MALIYET-MS2 duzeltme turu 1, B1/B3).
     *
     * NEDEN PAYLOAD'DA: maliyet alanlari (`costPrice`/`costTotal`) bu event'le FOREIGN
     * kopyalara tasiniyordu ama KAYNAGI tasinmiyordu. Reporting kopyasi bu yuzden
     * kullanicinin elle yazdigi (`manual`) maliyeti hic goremiyor, `canOverrideCost`
     * kurali orada etkisiz kaliyor ve katman maliyeti manuel degeri sessizce eziyordu
     * (orders 70 <-> reporting 120).
     *
     * `costSequence` ayni sebeple tasinir: siralamasi bozuk gelen ESKI bir siparis
     * guncellemesi, kaleme zaten uygulanmis DAHA YENI bir kumulatif maliyeti geri almasin.
     *
     * Alanlar YOKSA (alani doldurmayan yayinci) tuketici eski davranisla calisir; sozlesme kirilmaz.
     */
    costSource?: CostSource;
    costSequence?: number;
    /**
     * Kalem komisyonunun KAYNAGI (opsiyonel, additive — UC-1688): `estimate` (oran tahmini),
     * `marketplace` (pazaryeri kesin tutari), `manual`. Yoksa tuketici eski davranisla calisir.
     */
    commissionSource?: CostSource;
    cancelled?: boolean;
    cancelledQuantity?: number;
    cancelledDate?: Date;
    returned?: boolean;
    returnedQuantity?: number;
    uniqueCode?: string | null;
    currency: CurrencyCode;
    returnStatus?: ReturnStatus;
    returnTrackingNumber?: string;
    returnNotes?: string;
    returnId?: string;
    returnItemId?: string;
    originalOrderProduct?: string;
    isDuplicated?: boolean;
    fields?: Record<string, any>;
    isMainPackageProduct?: boolean;
    isSubPackageProduct?: boolean;
    image?: string;
}
//# sourceMappingURL=order-created-event.d.ts.map