import { ResourceName } from '../types/resourceName';
import { IntegrationStatus } from '../types/integration-status';
import { Subjects } from './subjects';
export interface CatalogMappingCreatedEventData {
    id: string;
    uuid: string;
    user: string;
    product: string;
    combination?: string;
    integrationName: ResourceName;
    /** UC-5082: eşleşmenin ait olduğu (kalem düzeyi; ek mağazada dolu, birincilde boş) mağaza bağlantısı (`UserIntegrationSettings` kimliği). Boşsa birincil/bilinmiyor; alanı bilmeyen yayıncı ve tüketici bugünkü gibi çalışır */
    settingsId?: string;
    integrationData: {
        id: string;
        status: IntegrationStatus;
        lastSyncedAt: Date;
        mappings: Record<string, string>;
        metadata: Record<string, any>;
        parentId?: string;
        variantId?: string;
        platformCustomSku?: string;
        platformCustomBarcode?: string;
    };
    isVariant: boolean;
    parentMapping?: string;
    price: number;
    listPrice?: number;
    priceVersion: number;
    priceUpdateTimestamp: Date;
    priceSource?: string;
    version: number;
}
export interface CatalogMappingCreatedEvent {
    subject: Subjects.CatalogMappingCreated;
    data: {
        list: CatalogMappingCreatedEventData[];
    };
}
//# sourceMappingURL=catalog-mapping-created-event.d.ts.map