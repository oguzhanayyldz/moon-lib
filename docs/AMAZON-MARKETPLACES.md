# Amazon pazar tablosu (tek kaynak)

Kod: `src/common/constants/amazon-marketplaces.constants.ts` · Kart: UC-4794 (Amazon B1)

Amazon SP-API'nin 23 pazarı için kimlik, bölge, para birimi, dil, Seller Central adresi ve saat dilimi burada tutulur. Servislerde bu değerler sabit yazılmaz; tablodan okunur.

## Dışa açılanlar

| Ad | Ne |
|---|---|
| `AMAZON_MARKETPLACES` | 23 satırlık tablo |
| `AmazonMarketplaceInfo`, `AmazonRegion`, `AmazonCountryCode` | Tipler |
| `getAmazonMarketplaceById(id)` / `getAmazonMarketplaceByCountry(kod)` | Arama; yoksa `undefined` |
| `isKnownAmazonMarketplace(id)` | Kimlik tabloda mı |
| `AMAZON_REGION_ENDPOINTS`, `getAmazonEndpoint(bölge, sandbox)` | Bölge uç noktaları |

Tablo bir ülkeyi kullanıcıya **açmaz**. Kullanıcıya açık ülkeler (beyaz liste) moon amazon servisindedir ve bugün yalnız TR'dir.

## Kaynaklar

| Sütun | Kaynak | Doğrulama |
|---|---|---|
| marketplaceId, bölge | https://developer-docs.amazon/sp-api/docs/marketplace-ids | 15.12.2026, ARASTIRMA-AMZ-01 §1 |
| Seller Central adresi | https://developer-docs.amazon/sp-api/docs/seller-central-urls | 15.12.2026, ARASTIRMA-AMZ-01 §1 |
| Bölge uç noktaları | moon amazon servisinin önceki `REGION_ENDPOINTS` değerleri | Aynen taşındı |
| Para birimi, dil, saat dilimi | ISO 4217, BCP-47 (`xx_YY`), IANA | **Amazon sayfalarında yazmaz.** B4'te Sellers API `getMarketplaceParticipations` yanıtıyla karşılaştırılacak |

Para birimleri `CurrencyCode` enum'uyla tutarlıdır (BRL/MXN/PLN/ZAR/EGP/INR/SGD UC-4799 ile eklendi). Birim testi bunu denetler.

## Tablo

| Bölge | Ülke | marketplaceId | Para | Dil | Seller Central | Saat dilimi |
|---|---|---|---|---|---|---|
| na | ABD | ATVPDKIKX0DER | USD | en_US | sellercentral.amazon.com | America/Los_Angeles |
| na | Kanada | A2EUQ1WTGCTBG2 | CAD | en_CA, fr_CA | sellercentral.amazon.ca | America/Los_Angeles |
| na | Meksika | A1AM78C64UM0Y8 | MXN | es_MX | sellercentral.amazon.com.mx | America/Mexico_City |
| na | Brezilya | A2Q3Y263D00KWC | BRL | pt_BR | sellercentral.amazon.com.br | America/Sao_Paulo |
| eu | İngiltere | A1F83G8C2ARO7P | GBP | en_GB | sellercentral-europe.amazon.com | Europe/London |
| eu | Almanya | A1PA6795UKMFR9 | EUR | de_DE | sellercentral-europe.amazon.com | Europe/Berlin |
| eu | Fransa | A13V1IB3VIYZZH | EUR | fr_FR | sellercentral-europe.amazon.com | Europe/Paris |
| eu | İtalya | APJ6JRA9NG5V4 | EUR | it_IT | sellercentral-europe.amazon.com | Europe/Rome |
| eu | İspanya | A1RKKUPIHCS9HS | EUR | es_ES | sellercentral-europe.amazon.com | Europe/Madrid |
| eu | Hollanda | A1805IZSGTT6HS | EUR | nl_NL | sellercentral.amazon.nl | Europe/Amsterdam |
| eu | Belçika | AMEN7PMS3EDWL | EUR | fr_BE, nl_BE | sellercentral.amazon.com.be | Europe/Brussels |
| eu | İrlanda | A28R8C7NBKEWEA | EUR | en_IE | sellercentral.amazon.ie | Europe/Dublin |
| eu | İsveç | A2NODRKZP88ZB9 | SEK | sv_SE | sellercentral.amazon.se | Europe/Stockholm |
| eu | Polonya | A1C3SOZRARQ6R3 | PLN | pl_PL | sellercentral.amazon.pl | Europe/Warsaw |
| eu | Türkiye | A33AVAJ2PDY3EV | TRY | tr_TR | sellercentral.amazon.com.tr | Europe/Istanbul |
| eu | BAE | A2VIGQ35RCS4UG | AED | en_AE, ar_AE | sellercentral.amazon.ae | Asia/Dubai |
| eu | Suudi Arabistan | A17E79C6D8DWNP | SAR | ar_SA | sellercentral.amazon.sa | Asia/Riyadh |
| eu | Mısır | ARBP9OOSHTCHU | EGP | ar_EG | sellercentral.amazon.eg | Africa/Cairo |
| eu | Güney Afrika | AE08WJ6YKNBMC | ZAR | en_ZA | sellercentral.amazon.co.za | Africa/Johannesburg |
| eu | Hindistan | A21TJRUUN4KGV | INR | en_IN, hi_IN | sellercentral.amazon.in | Asia/Kolkata |
| fe | Japonya | A1VC38T7YXB528 | JPY | ja_JP | sellercentral.amazon.co.jp | Asia/Tokyo |
| fe | Avustralya | A39IBJ37TRP1C6 | AUD | en_AU | sellercentral.amazon.com.au | Australia/Sydney |
| fe | Singapur | A19VAU5U5O7RUS | SGD | en_SG | sellercentral.amazon.sg | Asia/Singapore |

Dil sütununda ilk değer birincil dildir (`language`), tamamı `languages` alanındadır.

## Değiştirme kuralı

Yeni pazar ya da düzeltme yalnız bu dosyada yapılır; satırın kaynağı bu belgedeki tabloya da yazılır. Birim testi (`src/__tests__/amazonMarketplaces.uc4794.test.ts`) TR satırını önceki sabitlerle birebir kilitler.
