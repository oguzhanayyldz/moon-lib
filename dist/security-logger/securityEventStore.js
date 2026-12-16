"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SECURITY_EVENT_TTL_INDEX = exports.SECURITY_EVENT_COLLECTION = exports.SECURITY_EVENT_TTL_SECONDS = exports.SECURITY_EVENT_RETENTION_DAYS = void 0;
exports.setSecurityEventSink = setSecurityEventSink;
exports.getSecurityEventSink = getSecurityEventSink;
exports.ensureSecurityEventTtlIndex = ensureSecurityEventTtlIndex;
exports.enableSecurityEventPersistence = enableSecurityEventPersistence;
/**
 * UC-4847 — Güvenlik olaylarının kalıcı saklanması (Amazon veri koruma politikası 2.6.1: en az 12 ay).
 *
 * Pod stdout günlükleri kubelet tarafından günler içinde döndürülür ve kümede günlük toplayıcı yoktur
 * (infra/k8s-single). Bu yüzden olaylar her servisin kendi Mongo veritabanında TTL'li bir koleksiyona
 * yazılır. Süre sabittir ve 365 günün altına inemez (test ile kilitli): 12 ay + 1 ay pay.
 */
exports.SECURITY_EVENT_RETENTION_DAYS = 400;
exports.SECURITY_EVENT_TTL_SECONDS = exports.SECURITY_EVENT_RETENTION_DAYS * 24 * 60 * 60;
exports.SECURITY_EVENT_COLLECTION = 'securityevents';
exports.SECURITY_EVENT_TTL_INDEX = 'security_event_retention_ttl';
let sink;
/** Kalıcı yazıcıyı ayarlar (testte ya da kapatmak için `undefined`). */
function setSecurityEventSink(next) {
    sink = next;
}
function getSecurityEventSink() {
    return sink;
}
/**
 * TTL indeksini kurar. İdempotent: aynı ad + aynı seçenekle `createIndex` Mongo'da no-op'tur,
 * her servis başlangıcında güvenle koşar.
 */
function ensureSecurityEventTtlIndex(connection) {
    return __awaiter(this, void 0, void 0, function* () {
        // mongoose koleksiyonu bağlantı açılana kadar komutu tamponlar (connection.db henüz yokken de güvenli)
        return connection
            .collection(exports.SECURITY_EVENT_COLLECTION)
            .createIndex({ occurredAt: 1 }, { name: exports.SECURITY_EVENT_TTL_INDEX, expireAfterSeconds: exports.SECURITY_EVENT_TTL_SECONDS });
    });
}
/**
 * Servisin bağlantısında güvenlik olayı saklamayı açar: TTL indeksini kurar ve yazıcıyı bağlar.
 * `initializeModels*` içinden çağrılır; başlangıcı bekletmez, indeks hatası servisi durdurmaz.
 */
function enableSecurityEventPersistence(connection, log) {
    setSecurityEventSink(record => connection.collection(exports.SECURITY_EVENT_COLLECTION).insertOne(Object.assign({}, record)));
    return Promise.resolve()
        .then(() => ensureSecurityEventTtlIndex(connection))
        .then(name => {
        log.info(`Security event TTL index ensured: ${name} (${exports.SECURITY_EVENT_RETENTION_DAYS} days)`);
    })
        .catch(error => {
        log.warn('Security event TTL index could not be ensured', { error: error === null || error === void 0 ? void 0 : error.message });
    });
}
