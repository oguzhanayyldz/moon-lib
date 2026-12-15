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
export type AmazonCountryCode = 'US' | 'CA' | 'MX' | 'BR' | 'GB' | 'DE' | 'FR' | 'IT' | 'ES' | 'NL' | 'BE' | 'IE' | 'SE' | 'PL' | 'TR' | 'AE' | 'SA' | 'EG' | 'ZA' | 'IN' | 'JP' | 'AU' | 'SG';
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
export declare const AMAZON_REGION_ENDPOINTS: Readonly<Record<AmazonRegion, {
    readonly production: string;
    readonly sandbox: string;
}>>;
/** 23 Amazon pazarı. Sıra: na, eu, fe (araştırma raporu ARASTIRMA-AMZ-01 §1). */
export declare const AMAZON_MARKETPLACES: readonly AmazonMarketplaceInfo[];
/** Pazar kimliğine göre arama; tabloda yoksa undefined */
export declare function getAmazonMarketplaceById(marketplaceId: string | undefined | null): AmazonMarketplaceInfo | undefined;
/** Ülke koduna göre arama; tabloda yoksa undefined */
export declare function getAmazonMarketplaceByCountry(countryCode: AmazonCountryCode): AmazonMarketplaceInfo | undefined;
/** Pazar kimliği tabloda mı? (Kullanıcıya açık olup olmadığını SÖYLEMEZ; o beyaz listenin işidir.) */
export declare function isKnownAmazonMarketplace(marketplaceId: string | undefined | null): boolean;
/** Bölge ve ortama göre SP-API uç noktası */
export declare function getAmazonEndpoint(region: AmazonRegion, sandbox: boolean): string;
//# sourceMappingURL=amazon-marketplaces.constants.d.ts.map