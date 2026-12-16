"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.priceUniqueCode = exports.mappingUniqueCode = void 0;
const core_1 = require("./core");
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
// UC-5095 (INC-5082 B1): kimlik dize, ObjectId, `{ _id }` ya da populate edilmiş kayıt olabilir. `String()` nesneyi
// `[object Object]` yapıp KALICI tekil anahtarı bozardı; `createUniqueCode`'un da kullandığı `getRefDataId` kimliği çıkarır.
// Kimliği çözülemeyen nesnede `getRefDataId` hata verir (sessizce bozuk anahtar yazmaktan iyidir).
const cleanSettingsId = (settingsId) => {
    if (settingsId === undefined || settingsId === null)
        return undefined;
    const text = (0, core_1.getRefDataId)(settingsId).trim();
    return text === '' ? undefined : text;
};
/** CatalogMapping tekil anahtarı. Kimliksiz girdide eski `createUniqueCode` formülüyle aynıdır. */
const mappingUniqueCode = (input) => (0, core_1.createUniqueCode)({
    user: input.user,
    integrationName: input.integrationName,
    product: input.product,
    combination: input.combination,
    parentMapping: input.parentMapping,
    settingsId: cleanSettingsId(input.settingsId),
});
exports.mappingUniqueCode = mappingUniqueCode;
/** Price tekil anahtarı. Kimliksiz girdide eski `createUniqueCode` formülüyle aynıdır. */
const priceUniqueCode = (input) => (0, core_1.createUniqueCode)({
    user: input.user,
    product: input.product,
    combination: input.combination,
    integrationName: input.integrationName,
    settingsId: cleanSettingsId(input.settingsId),
});
exports.priceUniqueCode = priceUniqueCode;
//# sourceMappingURL=storeUniqueCode.js.map