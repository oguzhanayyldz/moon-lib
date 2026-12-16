import { IntegrationStatus } from "../types/integration-status";
import { ResourceName } from "../types/resourceName";
import { Subjects } from "./subjects";

export interface CatalogMappingUpdated {
    id: string;
    uuid: string;
    user: string;
    product: string;
    combination?: string;
    version: number;
    integrationName: ResourceName;
    /** UC-5082: eşleşmenin ait olduğu (kalem düzeyi; ek mağazada dolu, birincilde boş) mağaza bağlantısı (`UserIntegrationSettings` kimliği). Boşsa birincil/bilinmiyor; alanı bilmeyen yayıncı ve tüketici bugünkü gibi çalışır */
    settingsId?: string;
    integrationData: {
        id?: string;
        status: IntegrationStatus;
        lastSyncedAt: Date;
        mappings?: Record<string, string>;
        metadata?: Record<string, any>;
        attributeValues?: Record<string, any>;
        parentId?: string;
        variantId?: string;
        platformCustomSku?: string;
        platformCustomBarcode?: string;
    };
    isVariant: boolean;
    parentMapping?: string;
    name?: string;
    description?: string;
    price: number;
    listPrice?: number;
    priceVersion: number;
    priceUpdateTimestamp: Date;
    priceSource?: string;
    uniqueCode?: string | null;
    deleted?: boolean;
    deletionDate?: Date | null;
}

// Alias export for consistency with CatalogMappingCreatedEventData naming pattern
export type CatalogMappingUpdatedEventData = CatalogMappingUpdated;

export interface CatalogMappingUpdatedEvent {
    subject: Subjects.CatalogMappingUpdated;
    data: {
        list: CatalogMappingUpdatedEventData[];
    };
}
