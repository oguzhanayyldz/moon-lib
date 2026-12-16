import { Subjects } from "./subjects";
import { ResourceName } from "../types/resourceName";
import { CurrencyCode } from "../types/currency-code";

export interface ProductPriceUpdatedEvent {
    subject: Subjects.ProductPriceUpdated;
    data: {
        requestId: string;
        userId: string;
        list: ProductPriceUpdated[];
        integrationName?: ResourceName;
        /** UC-5082: olay düzeyinde fiyatın ait olduğu (kalemde de verilirse kalem önceliklidir) mağaza bağlantısı (`UserIntegrationSettings` kimliği). Boşsa birincil/bilinmiyor; alanı bilmeyen yayıncı ve tüketici bugünkü gibi çalışır */
        settingsId?: string;
    }
}

export interface ProductPriceUpdated {
    id: string,
    product: string,
    combination?: string,
    price: number,
    listPrice?: number,
    /**
     * SABIT maliyet — kullanicinin beyan ettigi alis fiyati (issue #683).
     *
     * Orders bunu Product FOREIGN kopyasina yazar ve maliyet katmani BULUNAMAYAN
     * siparislerde kalem maliyeti olarak kullanir (CostSource.Fixed). Katman varsa
     * `OrderProductCostAssigned` bunu ezer — katman daha kesin bir kaynaktir.
     *
     * `Price.averageCost` (fatura ortalamasi) BURAYA KONMAZ: o bilgi amaclidir ve
     * siparis maliyetine girmez (bkz. docs/architecture/maliyet-kurgusu.md).
     */
    costPrice?: number,
    version: number,  // Version bilgisini de ekleyin
    source: ResourceName,
    integrationName?: ResourceName,
    /** UC-5082: kalem düzeyinde fiyatın ait olduğu (`Price` kaydı mağaza başına; ek mağazada dolu, birincilde boş) mağaza bağlantısı (`UserIntegrationSettings` kimliği). Boşsa birincil/bilinmiyor; alanı bilmeyen yayıncı ve tüketici bugünkü gibi çalışır */
    settingsId?: string;
    sourceTimestamp: Date,
    updateRequestId?: string
}