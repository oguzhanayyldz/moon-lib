export enum CurrencyCode {
    USD = "USD",
    EUR = "EUR",
    TRY = "TRY",
    GBP = "GBP",
    JPY= "JPY",
    // UC-1946: eBay/Etsy/Amazon yurtdışı siparişleri için. Hepsi TCMB günlük kur dosyasında (Unit=1) yayınlanır.
    CAD = "CAD",
    AUD = "AUD",
    CHF = "CHF",
    SEK = "SEK",
    NOK = "NOK",
    DKK = "DKK",
    SAR = "SAR",
    AED = "AED",
    CNY = "CNY",
    // UC-4799: Amazon (MX/BR/PL/ZA/EG/IN/SG) siparişleri için. TCMB günlük kurunda YOKTUR; orders ikinci kaynak olarak
    // ECB (MXN, BRL, PLN, ZAR, INR, SGD) kullanır. EGP için resmî kaynak yok: sipariş aktarılır, kur boş kalır.
    MXN = "MXN",
    BRL = "BRL",
    PLN = "PLN",
    ZAR = "ZAR",
    EGP = "EGP",
    INR = "INR",
    SGD = "SGD",
    // ... diğer para birimi kodları
}
