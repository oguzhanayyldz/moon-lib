import mongoose from 'mongoose';

/**
 * UC-4847 — Güvenlik olaylarının kalıcı saklanması (Amazon veri koruma politikası 2.6.1: en az 12 ay).
 *
 * Pod stdout günlükleri kubelet tarafından günler içinde döndürülür ve kümede günlük toplayıcı yoktur
 * (infra/k8s-single). Bu yüzden olaylar her servisin kendi Mongo veritabanında TTL'li bir koleksiyona
 * yazılır. Süre sabittir ve 365 günün altına inemez (test ile kilitli): 12 ay + 1 ay pay.
 */
export const SECURITY_EVENT_RETENTION_DAYS = 400;
export const SECURITY_EVENT_TTL_SECONDS = SECURITY_EVENT_RETENTION_DAYS * 24 * 60 * 60;
export const SECURITY_EVENT_COLLECTION = 'securityevents';
export const SECURITY_EVENT_TTL_INDEX = 'security_event_retention_ttl';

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
    error?: { name: string; message: string };
}

export type SecurityEventSink = (record: SecurityEventRecord) => Promise<unknown> | void;

let sink: SecurityEventSink | undefined;

/** Kalıcı yazıcıyı ayarlar (testte ya da kapatmak için `undefined`). */
export function setSecurityEventSink(next: SecurityEventSink | undefined): void {
    sink = next;
}

export function getSecurityEventSink(): SecurityEventSink | undefined {
    return sink;
}

/**
 * TTL indeksini kurar. İdempotent: aynı ad + aynı seçenekle `createIndex` Mongo'da no-op'tur,
 * her servis başlangıcında güvenle koşar.
 */
export async function ensureSecurityEventTtlIndex(connection: mongoose.Connection): Promise<string> {
    // mongoose koleksiyonu bağlantı açılana kadar komutu tamponlar (connection.db henüz yokken de güvenli)
    return connection
        .collection(SECURITY_EVENT_COLLECTION)
        .createIndex({ occurredAt: 1 }, { name: SECURITY_EVENT_TTL_INDEX, expireAfterSeconds: SECURITY_EVENT_TTL_SECONDS });
}

/**
 * Servisin bağlantısında güvenlik olayı saklamayı açar: TTL indeksini kurar ve yazıcıyı bağlar.
 * `initializeModels*` içinden çağrılır; başlangıcı bekletmez, indeks hatası servisi durdurmaz.
 */
export function enableSecurityEventPersistence(
    connection: mongoose.Connection,
    log: { info: (message: string) => unknown; warn: (message: string, meta?: Record<string, unknown>) => unknown }
): Promise<void> {
    setSecurityEventSink(record => connection.collection(SECURITY_EVENT_COLLECTION).insertOne({ ...record }));
    return Promise.resolve()
        .then(() => ensureSecurityEventTtlIndex(connection))
        .then(name => {
            log.info(`Security event TTL index ensured: ${name} (${SECURITY_EVENT_RETENTION_DAYS} days)`);
        })
        .catch(error => {
            log.warn('Security event TTL index could not be ensured', { error: (error as Error)?.message });
        });
}
