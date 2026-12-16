export interface MappingUniqueCodeInput {
    user: unknown;
    integrationName: unknown;
    product: unknown;
    combination?: unknown;
    parentMapping?: unknown;
    /** Yalnız ek mağaza bağlantısında dolu; birincilde boş bırakılır */
    settingsId?: unknown;
}
export interface PriceUniqueCodeInput {
    user: unknown;
    product: unknown;
    combination?: unknown;
    /** Boşsa sistem fiyatıdır */
    integrationName?: unknown;
    /** Yalnız ek mağaza bağlantısında dolu; birincilde ve sistem fiyatında boş bırakılır */
    settingsId?: unknown;
}
/** CatalogMapping tekil anahtarı. Kimliksiz girdide eski `createUniqueCode` formülüyle aynıdır. */
export declare const mappingUniqueCode: (input: MappingUniqueCodeInput) => string;
/** Price tekil anahtarı. Kimliksiz girdide eski `createUniqueCode` formülüyle aynıdır. */
export declare const priceUniqueCode: (input: PriceUniqueCodeInput) => string;
//# sourceMappingURL=storeUniqueCode.d.ts.map