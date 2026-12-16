import { Subjects } from "./subjects";
import { ResourceName } from "../types/resourceName";
import { ProductStockIntegrationUpdated, StockUpdateSettings } from '../interfaces/product-stock-integration-updated.interface';
export interface ProductStockIntegrationUpdatedEvent {
    subject: Subjects.ProductStockIntegrationUpdated;
    data: {
        requestId: string;
        userId: string;
        data: ProductStockIntegrationUpdated[];
        source?: ResourceName;
        /** UC-5082: stokun hedeflendiği (olay düzeyi) mağaza bağlantısı (`UserIntegrationSettings` kimliği). Boşsa birincil/bilinmiyor; alanı bilmeyen yayıncı ve tüketici bugünkü gibi çalışır */
        settingsId?: string;
        updateConfiguration?: StockUpdateSettings;
        timestamp?: Date;
    };
}
//# sourceMappingURL=product-stock-integration-updated-event.d.ts.map