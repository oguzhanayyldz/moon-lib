export enum Subjects {
    ProductCreated = "product:created",
    ProductUpdated = "product:updated",
    ProductIntegrationCreated = "product:integration:created",
    ProductIntegrationSynced = "product:integration:synced",
    ProductStockCreated = "product:stock:created",
    ProductStockUpdated = "product:stock:updated",
    // Combination/PPL/RPL event'leri tamamen kaldırıldı (issue #507)
    // ProductCreated/ProductUpdated payload'ında embed ediliyor
    UserCreated = "user:created",
    UserUpdated = "user:updated",
    UserConfigUpdated = "user:config:updated",
    // Hesap duzeyinde oturum iptali (TASK-MUFJ7F2IFKC77)
    // auth → subscription: `sessionsRevokedAt` damgasi. Redis servis basina izole,
    // UserUpdated `version` artmayan damgayi tasiyamaz — tek yol bu event.
    UserSessionsRevoked = "user:sessions:revoked",
    StockCreated = "stock:created",
    StockUpdated = "stock:updated",
    OrderCreated = "order:created",
    OrderUpdated = "order:updated",
    OrderProductUpdated = "order:product:updated",
    OrderStatusUpdated = "order:status:updated",
    OrderIntegrationCreated = "order:integration:created",
    IntegrationCommand = "integration:command",
    IntegrationCommandResult = "integration:command:result",
    EntityDeleted = "entity:deleted",
    ImportImagesFromUrls = 'cdn:import-images-from-urls',
    ImportImagesFromUrlsCompleted = 'cdn:import-images-from-urls-completed',
    DeleteProductImages = 'cdn:delete-product-images',
    DeleteProductImagesCompleted = 'cdn:delete-product-images-completed',
    ProductPriceIntegrationUpdated = "product:price:integration:updated",
    ProductPriceUpdated = "product:price:updated",
    ProductStockIntegrationUpdated = "product:stock:integration:updated",
    ProductImageIntegrationUpdated = "product:image:integration:updated",
    ProductErpIdUpdated = "product:erp-id:updated",
    CatalogMappingCreated = 'catalog.mapping.created',
    IntegrationCreated = 'integration.created',
    IntegrationUpdated = 'integration.updated',
    UserIntegrationSettings = 'user.integration.settings',
    OrderIntegrationStatusUpdated = "order:integration:status:updated",
    ProductMatched = "order:product:matched",
    NotificationCreated = "notification:created",
    EntityVersionUpdated = "entity:version-updated",
    EntityVersionBulkUpdated = "entity:version-bulk-updated",
    SyncRequested = "sync:requested",
    InvoiceCreated = "invoice:created",
    InvoiceUpdated = "invoice:updated",
    InvoiceFormalized = "invoice:formalized",
    InvoiceFailed = "invoice:failed",
    // OrderCargoUpdated tamamen kaldırıldı (issue #507)
    ShipmentCreated = "shipment:created",
    ShipmentUpdated = "shipment:updated",
    ExcelFileGenerated = "excel:file:generated",
    ExcelFileStored = "excel:file:stored",
    PlatformCategorySynced = "platform:category:synced",
    PlatformBrandSynced = "platform:brand:synced",
    CategoryCreated = "category:created",
    CategoryUpdated = "category:updated",
    BrandCreated = "brand:created",
    BrandUpdated = "brand:updated",
    // CustomerCreated/CustomerAddressCreated tamamen kaldırıldı (issue #507) — publisher yok
    CustomerUpdated = "customer:updated",
    CustomerAddressUpdated = "customer:address:updated",
    CatalogMappingUpdated = "catalog:mapping:updated",
    UpdateOrderCargoLabel = "update:order:cargo:label",

    // Order WorkPackage Info Bulk Event (Inventory → Orders)
    OrderWorkPackageInfoBulkUpdated = "order:workpackage-info:bulk-updated",

    // Price Processing
    PriceProcessingCompleted = "price:processing:completed",

    // Integration Auth Failure (issue #521)
    IntegrationAuthFailureExceeded = "integration:auth-failure:exceeded",

    // Subscription Events
    SubscriptionUpdated = "subscription:updated",
    SubscriptionPaymentCompleted = "subscription:payment:completed",
    /**
     * RESERVED — bilinçli olarak tutuluyor, SİLME! (bkz. issue #586 kapanış notu)
     * Şu an producer/listener yok; gelecekteki abonelik ödeme akışı için rezerve.
     * Mevcut davranış: SubscriptionService.publishPaymentFailed sadece bildirim atar.
     */
    SubscriptionPaymentFailed = "subscription:payment:failed",
    /**
     * RESERVED — bilinçli olarak tutuluyor, SİLME! (bkz. issue #586 kapanış notu)
     * Şu an producer/listener yok; gelecekteki abonelik faturalandırma akışının
     * downstream tüketicileri (muhasebe, raporlama) için rezerve.
     */
    SubscriptionInvoiceCreated = "subscription:invoice:created",

    // Stock Update Confirmation (issue #567)
    // Entegrasyon → catalog: stok platforma GERÇEKTEN yazıldı teyidi (async batch/sync sonucu)
    StockUpdateConfirmed = "stock:update:confirmed",

    // Eşleşen ürün (HB PRE_MATCHED) onayı (TASK-MURHHI9UCDMZW)
    // Entegrasyon → catalog: eşleşme verisi + karar durumu (CatalogMapping.preMatch)
    ProductPreMatchUpdated = "product:pre-match:updated",

    // Depo sayimi (issue #637)
    // inventory → integration + orders: sayim basladi/bitti.
    // Kilit paylasilan Redis anahtariyla TASINAMAZ — Redis her serviste izole
    // (inventory `/6`, integration `/0`, ayri secret'lar). Tek guvenilir yol NATS.
    StockCountStarted = "stock:count:started",
    StockCountFinished = "stock:count:finished",

    // Urun maliyeti guncellendi (issue #638)
    // inventory -> pricing: alis faturasi hareketli ortalama maliyeti degistirdi,
    // pricing bunu Price.costPrice'a yazar. Maliyet hesabi inventory'de yapilir cunku
    // formulun "mevcut stok" girdisi ProductStock'tur (inventory NATIVE) — pricing
    // oraya erisemez (Kural 2).
    ProductCostUpdated = "product:cost:updated",

    // Siparis kaleminin maliyeti ATANDI (issue #683, epic #677 Faz C).
    // Yayinlayan: inventory — rezervasyon aninda maliyet katmanlari tuketilir ve
    // tuketilen agirlikli birim maliyet bu event ile orders'a tasinir.
    // Dinleyen: orders (OrderProduct.costPrice/costTotal/costSource yazar)
    //
    // NEDEN AYRI EVENT: maliyet inventory'de hesaplanir (katmanlar orada NATIVE'dir),
    // ama siparis kalemi orders'a aittir. Kural 2 geregi inventory oraya yazamaz.
    OrderProductCostAssigned = "order:product:cost:assigned",

    // Pazaryeri hakedis (settlement) kayitlari cekildi (UC-1688, issue #693 Faz 6 — komisyon).
    // Yayinlayan: pazaryeri entegrasyonu (trendyol) — finans API'sinden periyodik cekilen yeni kayitlar.
    // Dinleyen: orders (kalem komisyonunu kesin tutarla kumulatif yazar, tahmini ezer).
    MarketplaceSettlementsFetched = "marketplace:settlements:fetched",

    // Amazon deposundaki (FBA) stok okundu (UC-4818). amazon -> inventory (salt okunur FBA deposu).
    // `ProductStockIntegrationUpdated` KULLANILMAZ: o olay adedi kullanicinin kendi rafina yazar.
    FbaStockReported = "fba:stock:reported",

    // Newsletter (issue #611)
    // auth → notification: bulten abonesine tek bir mail gonderilecek.
    // NotificationCreated YENIDEN KULLANILMADI: onun payload'i userId zorunlu kilar ve
    // listener bunu dedupe key'i olarak kullanir; bulten abonesi User DEGILDIR.
    NewsletterEmailRequested = "newsletter:email:requested",
}
