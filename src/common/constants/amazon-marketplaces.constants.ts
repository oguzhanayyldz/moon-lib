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
import { CurrencyCode } from '../types/currency-code';

/** Amazon SP-API bölgesi: na = Kuzey Amerika, eu = Avrupa (+ Orta Doğu, Hindistan, Afrika), fe = Uzak Doğu */
export type AmazonRegion = 'eu' | 'na' | 'fe';

/** Tablodaki ülke kodları (ISO 3166-1 alpha-2). Amazon İngiltere için 'GB' kullanılır. */
export type AmazonCountryCode =
    | 'US' | 'CA' | 'MX' | 'BR'
    | 'GB' | 'DE' | 'FR' | 'IT' | 'ES' | 'NL' | 'BE' | 'IE' | 'SE' | 'PL' | 'TR' | 'AE' | 'SA' | 'EG' | 'ZA' | 'IN'
    | 'JP' | 'AU' | 'SG';

export interface AmazonMarketplaceInfo {
    /** SP-API marketplaceId */
    readonly marketplaceId: string;
    /** ISO 3166-1 alpha-2 ülke kodu */
    readonly countryCode: AmazonCountryCode;
    /** SP-API bölgesi (uç nokta seçimi) */
    readonly region: AmazonRegion;
    /** Pazarın para birimi */
    readonly currency: CurrencyCode;
    /** Birincil dil etiketi (SP-API `language_tag` / `locale` biçimi, ör. tr_TR) */
    readonly language: string;
    /** Pazarın desteklediği tüm diller; ilki `language` ile aynıdır */
    readonly languages: readonly string[];
    /** Seller Central adresi (şemasız ana makine adı) */
    readonly sellerCentralHost: string;
    /** IANA saat dilimi */
    readonly timeZone: string;
}

/** Bölge başına SP-API uç noktaları */
export const AMAZON_REGION_ENDPOINTS: Readonly<Record<AmazonRegion, { readonly production: string; readonly sandbox: string }>> = {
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
export const AMAZON_MARKETPLACES: readonly AmazonMarketplaceInfo[] = [
    // ---- na ----
    { marketplaceId: 'ATVPDKIKX0DER', countryCode: 'US', region: 'na', currency: CurrencyCode.USD, language: 'en_US', languages: ['en_US'], sellerCentralHost: 'sellercentral.amazon.com', timeZone: 'America/Los_Angeles' },
    { marketplaceId: 'A2EUQ1WTGCTBG2', countryCode: 'CA', region: 'na', currency: CurrencyCode.CAD, language: 'en_CA', languages: ['en_CA', 'fr_CA'], sellerCentralHost: 'sellercentral.amazon.ca', timeZone: 'America/Los_Angeles' },
    { marketplaceId: 'A1AM78C64UM0Y8', countryCode: 'MX', region: 'na', currency: CurrencyCode.MXN, language: 'es_MX', languages: ['es_MX'], sellerCentralHost: 'sellercentral.amazon.com.mx', timeZone: 'America/Mexico_City' },
    { marketplaceId: 'A2Q3Y263D00KWC', countryCode: 'BR', region: 'na', currency: CurrencyCode.BRL, language: 'pt_BR', languages: ['pt_BR'], sellerCentralHost: 'sellercentral.amazon.com.br', timeZone: 'America/Sao_Paulo' },
    // ---- eu ----
    { marketplaceId: 'A1F83G8C2ARO7P', countryCode: 'GB', region: 'eu', currency: CurrencyCode.GBP, language: 'en_GB', languages: ['en_GB'], sellerCentralHost: EU_UNIFIED_SELLER_CENTRAL, timeZone: 'Europe/London' },
    { marketplaceId: 'A1PA6795UKMFR9', countryCode: 'DE', region: 'eu', currency: CurrencyCode.EUR, language: 'de_DE', languages: ['de_DE'], sellerCentralHost: EU_UNIFIED_SELLER_CENTRAL, timeZone: 'Europe/Berlin' },
    { marketplaceId: 'A13V1IB3VIYZZH', countryCode: 'FR', region: 'eu', currency: CurrencyCode.EUR, language: 'fr_FR', languages: ['fr_FR'], sellerCentralHost: EU_UNIFIED_SELLER_CENTRAL, timeZone: 'Europe/Paris' },
    { marketplaceId: 'APJ6JRA9NG5V4', countryCode: 'IT', region: 'eu', currency: CurrencyCode.EUR, language: 'it_IT', languages: ['it_IT'], sellerCentralHost: EU_UNIFIED_SELLER_CENTRAL, timeZone: 'Europe/Rome' },
    { marketplaceId: 'A1RKKUPIHCS9HS', countryCode: 'ES', region: 'eu', currency: CurrencyCode.EUR, language: 'es_ES', languages: ['es_ES'], sellerCentralHost: EU_UNIFIED_SELLER_CENTRAL, timeZone: 'Europe/Madrid' },
    { marketplaceId: 'A1805IZSGTT6HS', countryCode: 'NL', region: 'eu', currency: CurrencyCode.EUR, language: 'nl_NL', languages: ['nl_NL'], sellerCentralHost: 'sellercentral.amazon.nl', timeZone: 'Europe/Amsterdam' },
    { marketplaceId: 'AMEN7PMS3EDWL', countryCode: 'BE', region: 'eu', currency: CurrencyCode.EUR, language: 'fr_BE', languages: ['fr_BE', 'nl_BE'], sellerCentralHost: 'sellercentral.amazon.com.be', timeZone: 'Europe/Brussels' },
    { marketplaceId: 'A28R8C7NBKEWEA', countryCode: 'IE', region: 'eu', currency: CurrencyCode.EUR, language: 'en_IE', languages: ['en_IE'], sellerCentralHost: 'sellercentral.amazon.ie', timeZone: 'Europe/Dublin' },
    { marketplaceId: 'A2NODRKZP88ZB9', countryCode: 'SE', region: 'eu', currency: CurrencyCode.SEK, language: 'sv_SE', languages: ['sv_SE'], sellerCentralHost: 'sellercentral.amazon.se', timeZone: 'Europe/Stockholm' },
    { marketplaceId: 'A1C3SOZRARQ6R3', countryCode: 'PL', region: 'eu', currency: CurrencyCode.PLN, language: 'pl_PL', languages: ['pl_PL'], sellerCentralHost: 'sellercentral.amazon.pl', timeZone: 'Europe/Warsaw' },
    { marketplaceId: 'A33AVAJ2PDY3EV', countryCode: 'TR', region: 'eu', currency: CurrencyCode.TRY, language: 'tr_TR', languages: ['tr_TR'], sellerCentralHost: 'sellercentral.amazon.com.tr', timeZone: 'Europe/Istanbul' },
    { marketplaceId: 'A2VIGQ35RCS4UG', countryCode: 'AE', region: 'eu', currency: CurrencyCode.AED, language: 'en_AE', languages: ['en_AE', 'ar_AE'], sellerCentralHost: 'sellercentral.amazon.ae', timeZone: 'Asia/Dubai' },
    { marketplaceId: 'A17E79C6D8DWNP', countryCode: 'SA', region: 'eu', currency: CurrencyCode.SAR, language: 'ar_SA', languages: ['ar_SA'], sellerCentralHost: 'sellercentral.amazon.sa', timeZone: 'Asia/Riyadh' },
    { marketplaceId: 'ARBP9OOSHTCHU', countryCode: 'EG', region: 'eu', currency: CurrencyCode.EGP, language: 'ar_EG', languages: ['ar_EG'], sellerCentralHost: 'sellercentral.amazon.eg', timeZone: 'Africa/Cairo' },
    { marketplaceId: 'AE08WJ6YKNBMC', countryCode: 'ZA', region: 'eu', currency: CurrencyCode.ZAR, language: 'en_ZA', languages: ['en_ZA'], sellerCentralHost: 'sellercentral.amazon.co.za', timeZone: 'Africa/Johannesburg' },
    { marketplaceId: 'A21TJRUUN4KGV', countryCode: 'IN', region: 'eu', currency: CurrencyCode.INR, language: 'en_IN', languages: ['en_IN', 'hi_IN'], sellerCentralHost: 'sellercentral.amazon.in', timeZone: 'Asia/Kolkata' },
    // ---- fe ----
    { marketplaceId: 'A1VC38T7YXB528', countryCode: 'JP', region: 'fe', currency: CurrencyCode.JPY, language: 'ja_JP', languages: ['ja_JP'], sellerCentralHost: 'sellercentral.amazon.co.jp', timeZone: 'Asia/Tokyo' },
    { marketplaceId: 'A39IBJ37TRP1C6', countryCode: 'AU', region: 'fe', currency: CurrencyCode.AUD, language: 'en_AU', languages: ['en_AU'], sellerCentralHost: 'sellercentral.amazon.com.au', timeZone: 'Australia/Sydney' },
    { marketplaceId: 'A19VAU5U5O7RUS', countryCode: 'SG', region: 'fe', currency: CurrencyCode.SGD, language: 'en_SG', languages: ['en_SG'], sellerCentralHost: 'sellercentral.amazon.sg', timeZone: 'Asia/Singapore' },
];

/** Pazar kimliğine göre arama; tabloda yoksa undefined */
export function getAmazonMarketplaceById(marketplaceId: string | undefined | null): AmazonMarketplaceInfo | undefined {
    if (!marketplaceId) return undefined;
    return AMAZON_MARKETPLACES.find((m) => m.marketplaceId === marketplaceId);
}

/** Ülke koduna göre arama; tabloda yoksa undefined */
export function getAmazonMarketplaceByCountry(countryCode: AmazonCountryCode): AmazonMarketplaceInfo | undefined {
    return AMAZON_MARKETPLACES.find((m) => m.countryCode === countryCode);
}

/** Pazar kimliği tabloda mı? (Kullanıcıya açık olup olmadığını SÖYLEMEZ; o beyaz listenin işidir.) */
export function isKnownAmazonMarketplace(marketplaceId: string | undefined | null): boolean {
    return getAmazonMarketplaceById(marketplaceId) !== undefined;
}

/** Bölge ve ortama göre SP-API uç noktası */
export function getAmazonEndpoint(region: AmazonRegion, sandbox: boolean): string {
    const endpoints = AMAZON_REGION_ENDPOINTS[region];
    return sandbox ? endpoints.sandbox : endpoints.production;
}
