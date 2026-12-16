import mongoose from 'mongoose';
/**
 * UC-4847 — Güvenlik olaylarının kalıcı saklanması (Amazon veri koruma politikası 2.6.1: en az 12 ay).
 *
 * Pod stdout günlükleri kubelet tarafından günler içinde döndürülür ve kümede günlük toplayıcı yoktur
 * (infra/k8s-single). Bu yüzden olaylar her servisin kendi Mongo veritabanında TTL'li bir koleksiyona
 * yazılır. Süre sabittir ve 365 günün altına inemez (test ile kilitli): 12 ay + 1 ay pay.
 */
export declare const SECURITY_EVENT_RETENTION_DAYS = 400;
export declare const SECURITY_EVENT_TTL_SECONDS: number;
export declare const SECURITY_EVENT_COLLECTION = "securityevents";
export declare const SECURITY_EVENT_TTL_INDEX = "security_event_retention_ttl";
/** Maskelenmiş, saklanmaya hazır olay kaydı. Sır, token, parola ve ham kişisel veri İÇERMEZ. */
export interface SecurityEventRecord {
    occurredAt: Date;
    service: string;
    eventType: string;
    severity: string;
    level: string;
    message: string;
    correlationId: string;
    requestId?: string;
    userId?: string;
    sessionHash?: string;
    ipHash?: string;
    userAgent?: string;
    endpoint?: string;
    httpMethod?: string;
    securityReason?: string;
    blockedReason?: string;
    attemptCount?: number;
    blockDuration?: number;
    additionalData?: Record<string, unknown>;
    error?: {
        name: string;
        message: string;
    };
}
export type SecurityEventSink = (record: SecurityEventRecord) => Promise<unknown> | void;
/** Kalıcı yazıcıyı ayarlar (testte ya da kapatmak için `undefined`). */
export declare function setSecurityEventSink(next: SecurityEventSink | undefined): void;
export declare function getSecurityEventSink(): SecurityEventSink | undefined;
/**
 * TTL indeksini kurar. İdempotent: aynı ad + aynı seçenekle `createIndex` Mongo'da no-op'tur,
 * her servis başlangıcında güvenle koşar.
 */
export declare function ensureSecurityEventTtlIndex(connection: mongoose.Connection): Promise<string>;
/**
 * Servisin bağlantısında güvenlik olayı saklamayı açar: TTL indeksini kurar ve yazıcıyı bağlar.
 * `initializeModels*` içinden çağrılır; başlangıcı bekletmez, indeks hatası servisi durdurmaz.
 */
export declare function enableSecurityEventPersistence(connection: mongoose.Connection, log: {
    info: (message: string) => unknown;
    warn: (message: string, meta?: Record<string, unknown>) => unknown;
}): Promise<void>;
//# sourceMappingURL=securityEventStore.d.ts.map