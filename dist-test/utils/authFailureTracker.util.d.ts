import mongoose from 'mongoose';
import { OperationType } from '../enums/operation-type.enum';
import type { AuthFailureResponseSummary } from '../common/events/integration-auth-failure-exceeded-event';
export interface AuthFailureTrackerContext {
    userId: string;
    integrationId: string;
    integrationName: string;
    /** Tek operasyonun auth-failure esigi. Varsayilan: 5 */
    threshold?: number;
    /**
     * Akilli pasiflestirme esigi (issue #566): Entegrasyonu pasife cekmek icin
     * KAC FARKLI operasyon turunun kendi auth esigini asmasi gerektigi. Varsayilan: 2
     */
    deactivationOperationThreshold?: number;
    /**
     * UC-4791: baglanti kimligi (UserIntegrationSettings._id). Verilirse sayaclar o baglantiya ozel tutulur
     * (bir magazanin hatasi digerini kapatmaz); verilmezse bugunku anahtarlar aynen kullanilir.
     */
    settingsId?: string;
}
/**
 * Entegrasyon API client'larinda ardisik 401/403 auth hatalarini OPERASYON BAZINDA takip eder
 * (issue #521 + operation-aware #566).
 *
 * Tek bir bozuk operasyon (orn. FETCH_INVOICES) artik tum entegrasyonu pasife cekmez:
 *  - Her operasyon turunun kendi sayaci vardir; esik asilinca o operasyon "fail eden operasyonlar"
 *    SET'ine eklenir ve ilgili operasyonun devresi (CircuitBreaker) acilir.
 *  - Entegrasyon SADECE birden fazla farkli operasyon turu (>= deactivationOperationThreshold)
 *    kendi esigini astiginda — yani gercek bir credential-geneli sorun varsa — pasife cekilir.
 *  - Basarili bir cagri yalnizca KENDI operasyonunun sayacini sifirlar.
 *
 * Redis key'leri (TTL 24 saat):
 *  - Operasyon sayaci: integration:auth-failures:{userId}:{integrationId}:{operationType}
 *  - Fail eden operasyonlar SET'i: integration:auth-failed-ops:{userId}:{integrationId}
 */
export declare class AuthFailureTracker {
    private static readonly DEFAULT_THRESHOLD;
    private static readonly DEFAULT_DEACTIVATION_OP_THRESHOLD;
    private static readonly TTL_SECONDS;
    private static connection?;
    /**
     * Servis startup'inda cagrilir — Outbox event publish'i icin mongoose connection'i inject eder.
     * moon-lib pattern (retryableListener, eventPublisherJob) ile tutarli: explicit connection injection.
     */
    static initialize(connection: mongoose.Connection): void;
    /**
     * Operasyon bazli sayac key'i. operationType verilmezse OTHER bucket'ina dusler (geriye uyumlu).
     */
    static getKey(userId: string, integrationId: string, operationType?: OperationType | string, settingsId?: string): string;
    /**
     * Esigini asan farkli operasyon turlerini tutan SET key'i (akilli pasiflestirme karari icin).
     */
    static getFailedOpsKey(userId: string, integrationId: string, settingsId?: string): string;
    /**
     * 401/403 (ya da kesin kimlik sinyali) aldiginda ILGILI OPERASYONUN counter'ini artir.
     * `options.definite` true ise pasiflestirme icin tek operasyon turu yeter (UC-1268).
     * Operasyon kendi esigini asarsa fail-eden-operasyonlar SET'ine eklenir; SET boyutu
     * deactivationOperationThreshold'a ulasirsa (gercek credential sorunu) event publish edilir.
     * @returns Guncel operasyon counter degeri (Redis hatasi durumunda 0)
     */
    static increment(context: AuthFailureTrackerContext, lastErrorStatus: number, lastErrorMessage?: string, operationType?: OperationType | string, options?: {
        definite?: boolean;
        responseSummary?: AuthFailureResponseSummary;
    }): Promise<number>;
    /**
     * Bir operasyon kendi esigini astiginda cagrilir.
     * Operasyonu fail-eden-operasyonlar SET'ine ekler ve SET boyutuna gore
     * entegrasyonu pasife cekip cekmeyecegine karar verir.
     */
    private static evaluateDeactivation;
    /**
     * Basarili bir API call sonrasi counter'i sifirla.
     *  - operationType verilirse: YALNIZCA o operasyonun sayacini sifirlar ve SET'ten cikarir.
     *  - operationType verilmezse: TUM operasyon sayaclarini + fail-eden-operasyonlar SET'ini temizler
     *    (entegrasyon pasiflestirme/reaktivasyon sirasinda temiz baslangic icin).
     */
    static reset(userId: string, integrationId: string, operationType?: OperationType | string, settingsId?: string): Promise<void>;
    /**
     * UC-1310: UserIntegrationSettings olayindaki yeniden aktif edilen kayitlarin sayaclarini, CAGIRAN
     * servisin kendi Redis DB'sinde sifirlar. Her entegrasyon servisi farkli bir Redis DB'si kullanir;
     * integration servisindeki toggleActive/save reset'i kendi DB'sine gider ve buraya ulasamaz.
     *
     * Yalniz `reactivated === true && active === true` olan ve entegrasyonu belli (BASE kayit degil) ogeler
     * sifirlanir. Diger UserIntegrationSettings yayinlari (token yenileme, ayar kaydi, pasiflestirme)
     * sayaclara dokunmaz — yoksa bozuk kimlik hic esige ulasamazdi.
     * Olay tum entegrasyon servislerine gider; baska servise ait integrationId icin DEL yok-anahtar no-op'tur.
     * Hata firlatmaz (reset() Redis hatasini yutar, loglar).
     * @returns Sifirlama denenen oge sayisi
     */
    static resetOnReactivation(list: ReadonlyArray<{
        user: string;
        integration: string | null;
        active: boolean;
        reactivated?: boolean;
    }>): Promise<number>;
    /**
     * Mevcut counter degerini oku (debug/UI icin).
     *  - operationType verilirse: o operasyonun sayaci.
     *  - verilmezse: fail-eden tum operasyonlarin sayaclari toplami (best-effort aggregate).
     */
    static get(userId: string, integrationId: string, operationType?: OperationType | string, settingsId?: string): Promise<number>;
    /**
     * Threshold asildiginda IntegrationAuthFailureExceeded event'ini Outbox'a yaz.
     * AuthFailureTracker.initialize(connection) servis startup'inda cagrilmamissa
     * uyari log'lar ama exception fırlatmaz (API isteklerini kirmaz).
     */
    private static publishExceededEvent;
}
//# sourceMappingURL=authFailureTracker.util.d.ts.map