import { createUniqueCode } from './core';

/**
 * UC-5082: eşleşme ve fiyat tekil anahtarlarının tek kaynağı (UC-4798).
 *
 * Kural: `settingsId` HER ZAMAN son alandır ve yalnız doluysa eklenir. Birincil bağlantıda (kimliksiz)
 * çıktı bugünkü `createUniqueCode` çıktısıyla BİREBİR aynıdır; böylece mevcut kayıtlar yeniden yazılmaz.
 * Boş ya da yalnız boşluktan oluşan kimlik "yok" sayılır (aksi halde anahtar sonuna fazladan `-` girerdi).
 *
 * Alan sırası kaynak formüllerden alındı (değiştirme):
 *  - catalog `catalogMapping.schema.ts`: user, integrationName, product, combination, parentMapping
 *  - pricing `price.schema.ts` ve `productPriceIntegrationUpdated.listener.ts`: user, product, combination, integrationName
 */

const cleanSettingsId = (settingsId: unknown): string | undefined => {
    if (settingsId === undefined || settingsId === null) return undefined;
    const text = String(settingsId).trim();
    return text === '' ? undefined : text;
};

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
export const mappingUniqueCode = (input: MappingUniqueCodeInput): string =>
    createUniqueCode({
        user: input.user,
        integrationName: input.integrationName,
        product: input.product,
        combination: input.combination,
        parentMapping: input.parentMapping,
        settingsId: cleanSettingsId(input.settingsId),
    });

/** Price tekil anahtarı. Kimliksiz girdide eski `createUniqueCode` formülüyle aynıdır. */
export const priceUniqueCode = (input: PriceUniqueCodeInput): string =>
    createUniqueCode({
        user: input.user,
        product: input.product,
        combination: input.combination,
        integrationName: input.integrationName,
        settingsId: cleanSettingsId(input.settingsId),
    });
