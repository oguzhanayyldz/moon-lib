import { Subjects } from "./subjects";
import { ResourceName } from "../types/resourceName";
import { PriceUpdateSettings, ProductPriceIntegrationUpdated } from "../interfaces/product-price-integration-updated.interface";

export interface ProductPriceIntegrationUpdatedEvent {
    subject: Subjects.ProductPriceIntegrationUpdated;
    data: {
        requestId: string;
        userId: string;
        data: ProductPriceIntegrationUpdated[];
        source?: ResourceName;
        integrationName?: ResourceName;
        /** UC-5082: fiyatın hedeflendiği (olay düzeyi, `integrationName` ile aynı düzey) mağaza bağlantısı (`UserIntegrationSettings` kimliği). Boşsa birincil/bilinmiyor; alanı bilmeyen yayıncı ve tüketici bugünkü gibi çalışır */
        settingsId?: string;
        updateConfiguration?: PriceUpdateSettings;
        timestamp?: Date;
        partIndex?: number;     // Part sırası (1-based) — part-based akış için
        totalParts?: number;    // Toplam part sayısı — HER part'ta gönderilir (NATS sırasız)
    }
}