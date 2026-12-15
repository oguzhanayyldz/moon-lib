"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AMAZON_MARKETPLACES = exports.AMAZON_REGION_ENDPOINTS = void 0;
exports.getAmazonMarketplaceById = getAmazonMarketplaceById;
exports.getAmazonMarketplaceByCountry = getAmazonMarketplaceByCountry;
exports.isKnownAmazonMarketplace = isKnownAmazonMarketplace;
exports.getAmazonEndpoint = getAmazonEndpoint;
/**
 * Amazon SP-API pazar (marketplace) tablosu — TEK KAYNAK (UC-4794, Amazon B1)
 *
 * 23 pazarın kimliği, bölgesi, para birimi, dili, Seller Central adresi ve saat dilimi burada tutulur.
 * Servislerde pazar kimliği, para birimi, dil etiketi, saat dilimi ya da bölge uç noktası sabiti YAZILMAZ;
 * bu tablodan okunur.
 *
 * Kaynaklar (15.12.2026'da doğrulandı):
 *  - Pazar kimliği + bölge: https://developer-docs.amazon/sp-api/docs/marketplace-ids
 *  - Seller Central adresi:  https://developer-docs.amazon/sp-api/docs/seller-central-urls
 *  - Bölge uç noktaları: moon amazon servisindeki mevcut `REGION_ENDPOINTS` değerleri (UC-4794 öncesi, aynen taşındı)
 *  - Para birimi, dil, saat dilimi: ISO 4217 / BCP-47 (xx_YY) / IANA bilgisidir; yukarıdaki iki Amazon sayfasında
 *    YAZMAZ. Uygulamada Sellers API getMarketplaceParticipations yanıtıyla karşılaştırılmalıdır (B4 kartı).
 *
 * Bu tablo bir ülkeyi kullanıcıya AÇMAZ. Kullanıcıya açık ülkeler servisteki beyaz listededir (bugün yalnız TR).
 */
const currency_code_1 = require("../types/currency-code");
/** Bölge başına SP-API uç noktaları */
exports.AMAZON_REGION_ENDPOINTS = {
    eu: {
        production: 'https://sellingpartnerapi-eu.amazon.com',
        sandbox: 'https://sandbox.sellingpartnerapi-eu.amazon.com',
    },
    na: {
        production: 'https://sellingpartnerapi-na.amazon.com',
        sandbox: 'https://sandbox.sellingpartnerapi-na.amazon.com',
    },
    fe: {
        production: 'https://sellingpartnerapi-fe.amazon.com',
        sandbox: 'https://sandbox.sellingpartnerapi-fe.amazon.com',
    },
};
const EU_UNIFIED_SELLER_CENTRAL = 'sellercentral-europe.amazon.com';
/** 23 Amazon pazarı. Sıra: na, eu, fe (araştırma raporu ARASTIRMA-AMZ-01 §1). */
exports.AMAZON_MARKETPLACES = [
    // ---- na ----
    { marketplaceId: 'ATVPDKIKX0DER', countryCode: 'US', region: 'na', currency: currency_code_1.CurrencyCode.USD, language: 'en_US', languages: ['en_US'], sellerCentralHost: 'sellercentral.amazon.com', timeZone: 'America/Los_Angeles' },
    { marketplaceId: 'A2EUQ1WTGCTBG2', countryCode: 'CA', region: 'na', currency: currency_code_1.CurrencyCode.CAD, language: 'en_CA', languages: ['en_CA', 'fr_CA'], sellerCentralHost: 'sellercentral.amazon.ca', timeZone: 'America/Los_Angeles' },
    { marketplaceId: 'A1AM78C64UM0Y8', countryCode: 'MX', region: 'na', currency: currency_code_1.CurrencyCode.MXN, language: 'es_MX', languages: ['es_MX'], sellerCentralHost: 'sellercentral.amazon.com.mx', timeZone: 'America/Mexico_City' },
    { marketplaceId: 'A2Q3Y263D00KWC', countryCode: 'BR', region: 'na', currency: currency_code_1.CurrencyCode.BRL, language: 'pt_BR', languages: ['pt_BR'], sellerCentralHost: 'sellercentral.amazon.com.br', timeZone: 'America/Sao_Paulo' },
    // ---- eu ----
    { marketplaceId: 'A1F83G8C2ARO7P', countryCode: 'GB', region: 'eu', currency: currency_code_1.CurrencyCode.GBP, language: 'en_GB', languages: ['en_GB'], sellerCentralHost: EU_UNIFIED_SELLER_CENTRAL, timeZone: 'Europe/London' },
    { marketplaceId: 'A1PA6795UKMFR9', countryCode: 'DE', region: 'eu', currency: currency_code_1.CurrencyCode.EUR, language: 'de_DE', languages: ['de_DE'], sellerCentralHost: EU_UNIFIED_SELLER_CENTRAL, timeZone: 'Europe/Berlin' },
    { marketplaceId: 'A13V1IB3VIYZZH', countryCode: 'FR', region: 'eu', currency: currency_code_1.CurrencyCode.EUR, language: 'fr_FR', languages: ['fr_FR'], sellerCentralHost: EU_UNIFIED_SELLER_CENTRAL, timeZone: 'Europe/Paris' },
    { marketplaceId: 'APJ6JRA9NG5V4', countryCode: 'IT', region: 'eu', currency: currency_code_1.CurrencyCode.EUR, language: 'it_IT', languages: ['it_IT'], sellerCentralHost: EU_UNIFIED_SELLER_CENTRAL, timeZone: 'Europe/Rome' },
    { marketplaceId: 'A1RKKUPIHCS9HS', countryCode: 'ES', region: 'eu', currency: currency_code_1.CurrencyCode.EUR, language: 'es_ES', languages: ['es_ES'], sellerCentralHost: EU_UNIFIED_SELLER_CENTRAL, timeZone: 'Europe/Madrid' },
    { marketplaceId: 'A1805IZSGTT6HS', countryCode: 'NL', region: 'eu', currency: currency_code_1.CurrencyCode.EUR, language: 'nl_NL', languages: ['nl_NL'], sellerCentralHost: 'sellercentral.amazon.nl', timeZone: 'Europe/Amsterdam' },
    { marketplaceId: 'AMEN7PMS3EDWL', countryCode: 'BE', region: 'eu', currency: currency_code_1.CurrencyCode.EUR, language: 'fr_BE', languages: ['fr_BE', 'nl_BE'], sellerCentralHost: 'sellercentral.amazon.com.be', timeZone: 'Europe/Brussels' },
    { marketplaceId: 'A28R8C7NBKEWEA', countryCode: 'IE', region: 'eu', currency: currency_code_1.CurrencyCode.EUR, language: 'en_IE', languages: ['en_IE'], sellerCentralHost: 'sellercentral.amazon.ie', timeZone: 'Europe/Dublin' },
    { marketplaceId: 'A2NODRKZP88ZB9', countryCode: 'SE', region: 'eu', currency: currency_code_1.CurrencyCode.SEK, language: 'sv_SE', languages: ['sv_SE'], sellerCentralHost: 'sellercentral.amazon.se', timeZone: 'Europe/Stockholm' },
    { marketplaceId: 'A1C3SOZRARQ6R3', countryCode: 'PL', region: 'eu', currency: currency_code_1.CurrencyCode.PLN, language: 'pl_PL', languages: ['pl_PL'], sellerCentralHost: 'sellercentral.amazon.pl', timeZone: 'Europe/Warsaw' },
    { marketplaceId: 'A33AVAJ2PDY3EV', countryCode: 'TR', region: 'eu', currency: currency_code_1.CurrencyCode.TRY, language: 'tr_TR', languages: ['tr_TR'], sellerCentralHost: 'sellercentral.amazon.com.tr', timeZone: 'Europe/Istanbul' },
    { marketplaceId: 'A2VIGQ35RCS4UG', countryCode: 'AE', region: 'eu', currency: currency_code_1.CurrencyCode.AED, language: 'en_AE', languages: ['en_AE', 'ar_AE'], sellerCentralHost: 'sellercentral.amazon.ae', timeZone: 'Asia/Dubai' },
    { marketplaceId: 'A17E79C6D8DWNP', countryCode: 'SA', region: 'eu', currency: currency_code_1.CurrencyCode.SAR, language: 'ar_SA', languages: ['ar_SA'], sellerCentralHost: 'sellercentral.amazon.sa', timeZone: 'Asia/Riyadh' },
    { marketplaceId: 'ARBP9OOSHTCHU', countryCode: 'EG', region: 'eu', currency: currency_code_1.CurrencyCode.EGP, language: 'ar_EG', languages: ['ar_EG'], sellerCentralHost: 'sellercentral.amazon.eg', timeZone: 'Africa/Cairo' },
    { marketplaceId: 'AE08WJ6YKNBMC', countryCode: 'ZA', region: 'eu', currency: currency_code_1.CurrencyCode.ZAR, language: 'en_ZA', languages: ['en_ZA'], sellerCentralHost: 'sellercentral.amazon.co.za', timeZone: 'Africa/Johannesburg' },
    { marketplaceId: 'A21TJRUUN4KGV', countryCode: 'IN', region: 'eu', currency: currency_code_1.CurrencyCode.INR, language: 'en_IN', languages: ['en_IN', 'hi_IN'], sellerCentralHost: 'sellercentral.amazon.in', timeZone: 'Asia/Kolkata' },
    // ---- fe ----
    { marketplaceId: 'A1VC38T7YXB528', countryCode: 'JP', region: 'fe', currency: currency_code_1.CurrencyCode.JPY, language: 'ja_JP', languages: ['ja_JP'], sellerCentralHost: 'sellercentral.amazon.co.jp', timeZone: 'Asia/Tokyo' },
    { marketplaceId: 'A39IBJ37TRP1C6', countryCode: 'AU', region: 'fe', currency: currency_code_1.CurrencyCode.AUD, language: 'en_AU', languages: ['en_AU'], sellerCentralHost: 'sellercentral.amazon.com.au', timeZone: 'Australia/Sydney' },
    { marketplaceId: 'A19VAU5U5O7RUS', countryCode: 'SG', region: 'fe', currency: currency_code_1.CurrencyCode.SGD, language: 'en_SG', languages: ['en_SG'], sellerCentralHost: 'sellercentral.amazon.sg', timeZone: 'Asia/Singapore' },
];
/** Pazar kimliğine göre arama; tabloda yoksa undefined */
function getAmazonMarketplaceById(marketplaceId) {
    if (!marketplaceId)
        return undefined;
    return exports.AMAZON_MARKETPLACES.find((m) => m.marketplaceId === marketplaceId);
}
/** Ülke koduna göre arama; tabloda yoksa undefined */
function getAmazonMarketplaceByCountry(countryCode) {
    return exports.AMAZON_MARKETPLACES.find((m) => m.countryCode === countryCode);
}
/** Pazar kimliği tabloda mı? (Kullanıcıya açık olup olmadığını SÖYLEMEZ; o beyaz listenin işidir.) */
function isKnownAmazonMarketplace(marketplaceId) {
    return getAmazonMarketplaceById(marketplaceId) !== undefined;
}
/** Bölge ve ortama göre SP-API uç noktası */
function getAmazonEndpoint(region, sandbox) {
    const endpoints = exports.AMAZON_REGION_ENDPOINTS[region];
    return sandbox ? endpoints.sandbox : endpoints.production;
}
//# sourceMappingURL=amazon-marketplaces.constants.js.map