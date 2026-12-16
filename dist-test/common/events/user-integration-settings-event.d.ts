import { Subjects } from "./subjects";
export interface SupportedAction {
    action: 'SYNC_ORDERS' | 'SYNC_PRODUCTS' | 'FETCH_IMAGES' | 'SYNC_BRANDS' | 'SYNC_CATEGORIES' | 'SYNC_ATTRIBUTES' | 'SYNC_ORDER_STATUSES' | 'MATCH_PRODUCTS' | 'FETCH_STOCKS' | 'FETCH_PRICES' | 'UPDATE_STOCK' | 'UPDATE_PRICE' | 'CREATE_INVOICE' | 'SEND_PRODUCTS' | 'FORMALIZE_ORDERS' | 'FETCH_PDF_LINKS' | 'FETCH_TRACKING_BULK' | 'CREATE_SHIPMENT_BULK' | 'FETCH_LOCATIONS';
    enabled: boolean;
    parameters?: any[];
}
/**
 * AutomationTrigger - Tetikleme tipi
 */
export declare enum ShipmentAutomationTrigger {
    STATUS_CHANGE = "STATUS_CHANGE",
    SCHEDULED = "SCHEDULED",
    MANUAL = "MANUAL"
}
/**
 * ScheduleFrequency - Zamanlama sıklığı
 */
export declare enum ShipmentScheduleFrequency {
    MINUTE = "minute",
    HOURLY = "hourly",
    DAILY = "daily",
    WEEKLY = "weekly"
}
/**
 * ShipmentSourceConditions - Kargo yönlendirme koşulları
 * Koşullar opsiyoneldir, tanımlanmamış koşul = her zaman eşleşir
 */
export interface ShipmentSourceConditions {
    cities?: string[];
    excludeCities?: string[];
    minOrderAmount?: number;
    maxOrderAmount?: number;
}
/**
 * ShipmentSettingsSource - Platform ↔ Kargo eşleştirmesi
 */
export interface ShipmentSettingsSource {
    integrationId: string;
    name: string;
    enabled: boolean;
    cargoIntegrationId?: string;
    cargoName?: string;
    autoSendOnOrderCreated?: boolean;
    priority?: number;
    conditions?: ShipmentSourceConditions;
}
/**
 * SenderInfo - Gönderici bilgileri (panel etiketi için)
 */
export interface ShipmentSenderInfo {
    name?: string;
    address?: string;
    phone?: string;
    /** UC-2879: gönderici e-postası (kargo alıcı e-postası boşken yedek kaynak); additive */
    email?: string;
}
/**
 * JobConfig - Genel job yapılandırması
 */
export interface ShipmentJobConfig {
    enabled: boolean;
    trigger?: ShipmentAutomationTrigger;
    targetOrderStatus?: string;
    scheduleFrequency?: ShipmentScheduleFrequency;
    scheduleValue?: string;
    scheduledTime?: string;
    autoPrintLabel?: boolean;
}
/**
 * JobStatistics - Job istatistikleri
 */
export interface ShipmentJobStatistics {
    totalProcessed: number;
    totalSuccess: number;
    totalFailed: number;
    lastRunAt?: Date | string | null;
    lastRunStatus?: 'SUCCESS' | 'FAILED' | 'PARTIAL' | null;
}
/**
 * ShipmentStatistics - Tüm job istatistikleri
 */
export interface ShipmentStatistics {
    shipmentCreation?: ShipmentJobStatistics;
    labelPrint?: ShipmentJobStatistics;
    trackingUpdate?: ShipmentJobStatistics;
    platformTrackingSync?: ShipmentJobStatistics;
}
/**
 * ShipmentSettings - Ana ayarlar objesi
 * UserIntegrationSettings.credentials.get('shipment_settings') içinde JSON olarak saklanır
 *
 * NOT: enabledForThisIntegration ve currentSource alanları runtime'da
 * Integration Service tarafından parse sırasında eklenir.
 */
export interface ShipmentSettings {
    enabled: boolean;
    useIntegrationCargoLabel: boolean;
    senderInfo?: ShipmentSenderInfo;
    sources: ShipmentSettingsSource[];
    fallbackCargoIntegrationId?: string;
    fallbackCargoName?: string;
    shipmentCreation?: ShipmentJobConfig;
    labelPrint?: ShipmentJobConfig;
    trackingUpdate?: ShipmentJobConfig;
    platformTrackingSync?: ShipmentJobConfig;
    minOrderAmount?: number;
    maxOrderAmount?: number;
    statistics?: ShipmentStatistics;
    lastUpdate?: Date | string | null;
    /** Bu entegrasyon için shipment ayarları aktif mi (runtime'da hesaplanır) */
    enabledForThisIntegration?: boolean;
    /** Bu entegrasyon için eşleşen source bilgisi (runtime'da hesaplanır) */
    currentSource?: ShipmentSettingsSource | null;
}
/**
 * InvoiceAutomationTrigger - Fatura otomasyon tetikleme tipi
 */
export declare enum InvoiceAutomationTrigger {
    STATUS_CHANGE = "STATUS_CHANGE",
    SCHEDULED = "SCHEDULED",
    MANUAL = "MANUAL",
    INVOICE_FORMALIZATION = "INVOICE_FORMALIZATION"
}
/**
 * InvoiceScheduleFrequency - Fatura zamanlama sıklığı
 */
export declare enum InvoiceScheduleFrequency {
    MINUTE = "minute",
    HOURLY = "hourly",
    DAILY = "daily",
    WEEKLY = "weekly"
}
/**
 * InvoiceSettingsSource - Platform → ERP eşleştirmesi
 */
export interface InvoiceSettingsSource {
    integrationId: string;
    name: string;
    erpIntegrationId: string;
    erpName: string;
    enabled: boolean;
}
/**
 * InvoiceJobConfig - Fatura job yapılandırması
 */
export interface InvoiceJobConfig {
    enabled: boolean;
    trigger?: InvoiceAutomationTrigger;
    targetOrderStatus?: string;
    scheduleFrequency?: InvoiceScheduleFrequency;
    scheduleValue?: string;
    scheduledTime?: string;
}
/**
 * InvoiceJobStatistics - Job istatistikleri
 */
export interface InvoiceJobStatistics {
    totalProcessed: number;
    totalSuccess: number;
    totalFailed: number;
    lastRunAt?: Date | string | null;
    lastRunStatus?: 'SUCCESS' | 'FAILED' | 'PARTIAL' | null;
}
/**
 * InvoiceStatistics - Tüm fatura job istatistikleri
 */
export interface InvoiceStatistics {
    invoiceCreation?: InvoiceJobStatistics;
    formalization?: InvoiceJobStatistics;
    pdfFetch?: InvoiceJobStatistics;
}
/**
 * InvoiceSettings - Ana fatura ayarları objesi
 * UserIntegrationSettings.credentials.get('invoice_settings') içinde JSON olarak saklanır
 *
 * NOT: enabledForThisIntegration ve currentSource alanları runtime'da
 * Integration Service tarafından parse sırasında eklenir.
 */
export interface InvoiceSettings {
    enabled: boolean;
    sources: InvoiceSettingsSource[];
    autoFormalize?: boolean;
    invoiceCreation?: InvoiceJobConfig;
    formalization?: InvoiceJobConfig;
    pdfFetch?: InvoiceJobConfig;
    minOrderAmount?: number;
    maxOrderAmount?: number;
    statistics?: InvoiceStatistics;
    lastUpdate?: Date | string | null;
    /** Bu entegrasyon için invoice ayarları aktif mi (runtime'da hesaplanır) */
    enabledForThisIntegration?: boolean;
    /** Bu entegrasyon için eşleşen source bilgisi (runtime'da hesaplanır) */
    currentSource?: InvoiceSettingsSource | null;
}
export interface UserIntegrationSettingsEvent {
    subject: Subjects.UserIntegrationSettings;
    data: {
        list: UserIntegrationSettingsData[];
    };
}
export interface UserIntegrationSettingsData {
    id: string;
    uuid: string;
    user: string;
    version: number;
    integration: string | null;
    credentials: {
        [key: string]: string;
    };
    active: boolean;
    lastSync?: Date;
    supportedActions?: SupportedAction[];
    uniqueCode?: string | null;
    creationDate?: Date;
    updatedOn?: Date;
    deleted?: boolean;
    deletionDate?: Date | null;
    /**
     * UC-1310: Kayit bu yayinda PASIFTEN AKTIFE gecti (kullanici elle actı ya da kimligi yeniden kaydetti).
     * Entegrasyon servisleri bu isaretle kendi Redis DB'lerindeki AuthFailureTracker sayaclarini sifirlar
     * (bkz. AuthFailureTracker.resetOnReactivation). Opsiyonel: alani bilmeyen yayinci/dinleyici etkilenmez;
     * yoksa "yeniden aktivasyon degil" sayilir.
     */
    reactivated?: boolean;
    /**
     * UC-4846: bağlantının kullanıcıya görünen takma adı (örn. "Trendyol Almanya").
     * Opsiyonel ve eklemeli: alanı bilmeyen yayıncı/dinleyici etkilenmez; yoksa kopya mevcut değerini korur.
     */
    alias?: string;
    /**
     * UC-4846: platformdaki mağaza/satıcı/ülke kimliği (Trendyol satıcı no, Amazon için `marketplaceId:sellerId`).
     * Aynı kullanıcı + platform + storeId ikinci kez bağlanamaz. Opsiyonel; yoksa kopya mevcut değerini korur.
     */
    storeId?: string;
    /**
     * UC-4846: kullanıcı başına platformda tek birincil bağlantı. Yoksa (eski kayıt/eski yayıncı) birincil sayılır.
     */
    isPrimary?: boolean;
    /**
     * UC-5082: bağlantının para birimi (ISO 4217, örn. `EUR`). Fiyat geçmişi satırı sabit TRY yerine bunu okur.
     * Opsiyonel ve eklemeli; yoksa kopya mevcut değerini korur, tüketici eski davranışa (TRY) düşer.
     */
    currency?: string;
}
//# sourceMappingURL=user-integration-settings-event.d.ts.map