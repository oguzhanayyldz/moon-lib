import { Subjects } from "./subjects";
/**
 * UC-2241: pasiflestirme olayina eklenen, platformun son hata yanitinin ozeti. Nedenin (kimlik mi,
 * kota mi, gecici ret mi) kalici saklanmasi icindir: istek loglari 14 gun, pod logu dakikalar,
 * Redis sayaclari 24 saat yasar. Yalniz secilmis basliklar ve maskeli govde basi tasinir.
 */
export interface AuthFailureResponseSummary {
    status: number;
    /** `Retry-After` basligi (varsa) */
    retryAfter?: string;
    /** `X-RateLimit-*` basliklari, kucuk harfli adla (varsa) */
    rateLimitHeaders?: Record<string, string>;
    /** Govdenin ilk 200 karakteri, ONCE maskelenmis sonra kesilmis */
    bodySnippet?: string;
    /**
     * UC-2295: yoklamayi tetikleyen neden (orn. tetiklenmis kimlik yoklamasi). Opsiyonel — geriye uyumlu;
     * eski yayincilar gondermez, summarizeAuthFailureResponse doldurmaz (yayinci kendi ekler).
     */
    trigger?: string;
}
/**
 * Auth hatasi esigi asildiginda yayinlanan event.
 * Integration servisi dinleyip UserIntegrationSettings.active=false yapar
 * ve kullaniciya in-app + email bildirim gonderir.
 *
 * Issue #566: Artik tek bir bozuk operasyon degil, BIRDEN FAZLA farkli operasyon
 * turu kendi auth esigini astiginda (gercek credential-geneli sorun) publish edilir.
 */
export interface IntegrationAuthFailureExceededEvent {
    subject: Subjects.IntegrationAuthFailureExceeded;
    data: {
        userId: string;
        integrationId: string;
        integrationName: string;
        failureCount: number;
        /** 401/403; UC-1268 sonrasi kesin kimlik sinyali veren entegrasyonlarda baska kod olabilir (n11: 400) */
        lastErrorStatus: number;
        lastErrorMessage?: string;
        timestamp: Date;
        /**
         * Issue #566: Auth esigini asan farkli operasyon turleri (orn. FETCH_ORDERS, UPDATE_STOCK).
         * Opsiyonel — geriye uyumlu (eski publisher'lar gondermez).
         */
        failedOperations?: string[];
        /**
         * UC-2241: esigi asan son hatanin yanit ozeti (durum, Retry-After, X-RateLimit-*, maskeli
         * govde basi). Opsiyonel — geriye uyumlu.
         */
        lastErrorResponse?: AuthFailureResponseSummary;
        /**
         * UC-4791: hatayı alan bağlantının kimliği (UserIntegrationSettings._id). Opsiyonel — geriye uyumlu;
         * kimliksiz sayaçtan gelen olayda alan hiç yazılmaz.
         */
        settingsId?: string;
    };
}
//# sourceMappingURL=integration-auth-failure-exceeded-event.d.ts.map