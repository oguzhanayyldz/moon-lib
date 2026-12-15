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
exports.AuthFailureTracker = void 0;
const redisWrapper_service_1 = require("../services/redisWrapper.service");
const logger_service_1 = require("../services/logger.service");
const outbox_schema_1 = require("../models/outbox.schema");
const subjects_1 = require("../common/events/subjects");
const operation_type_enum_1 = require("../enums/operation-type.enum");
const optimisticLocking_util_1 = require("./optimisticLocking.util");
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
class AuthFailureTracker {
    /**
     * Servis startup'inda cagrilir — Outbox event publish'i icin mongoose connection'i inject eder.
     * moon-lib pattern (retryableListener, eventPublisherJob) ile tutarli: explicit connection injection.
     */
    static initialize(connection) {
        AuthFailureTracker.connection = connection;
    }
    /**
     * Operasyon bazli sayac key'i. operationType verilmezse OTHER bucket'ina dusler (geriye uyumlu).
     */
    static getKey(userId, integrationId, operationType, settingsId) {
        const op = operationType || operation_type_enum_1.OperationType.OTHER;
        const base = `integration:auth-failures:${userId}:${integrationId}:${op}`;
        // UC-4791: kimlik yoksa bugunku anahtar bayt bayt ayni kalir (24 sa TTL'li sayaclar yayinda sifirlanmaz)
        return settingsId ? `${base}:${settingsId}` : base;
    }
    /**
     * Esigini asan farkli operasyon turlerini tutan SET key'i (akilli pasiflestirme karari icin).
     */
    static getFailedOpsKey(userId, integrationId, settingsId) {
        const base = `integration:auth-failed-ops:${userId}:${integrationId}`;
        return settingsId ? `${base}:${settingsId}` : base;
    }
    /**
     * 401/403 (ya da kesin kimlik sinyali) aldiginda ILGILI OPERASYONUN counter'ini artir.
     * `options.definite` true ise pasiflestirme icin tek operasyon turu yeter (UC-1268).
     * Operasyon kendi esigini asarsa fail-eden-operasyonlar SET'ine eklenir; SET boyutu
     * deactivationOperationThreshold'a ulasirsa (gercek credential sorunu) event publish edilir.
     * @returns Guncel operasyon counter degeri (Redis hatasi durumunda 0)
     */
    static increment(context, lastErrorStatus, lastErrorMessage, operationType, options) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a;
            const op = operationType || operation_type_enum_1.OperationType.OTHER;
            const key = AuthFailureTracker.getKey(context.userId, context.integrationId, op, context.settingsId);
            let count = 0;
            try {
                count = yield redisWrapper_service_1.redisWrapper.client.incr(key);
            }
            catch (redisError) {
                logger_service_1.logger.warn('AuthFailureTracker: Redis increment failed, skipping tracking', {
                    error: redisError.message,
                    userId: context.userId,
                    integrationId: context.integrationId,
                    operationType: op
                });
                return 0;
            }
            // TTL'i HER increment'te yenile: INCR ile EXPIRE arasinda servis crash olursa
            // key'in TTL'siz (kalici) kalmasini onler (#566 guvenlik incelemesi).
            // Ayri try: EXPIRE basarisiz olsa bile gecerli `count` korunur — esik/pasiflestirme
            // degerlendirmesi atlanmaz (best-effort TTL tazeleme).
            try {
                yield redisWrapper_service_1.redisWrapper.client.expire(key, AuthFailureTracker.TTL_SECONDS);
            }
            catch (expireError) {
                logger_service_1.logger.warn('AuthFailureTracker: Redis expire (TTL refresh) failed — counter still valid', {
                    error: expireError.message,
                    userId: context.userId,
                    integrationId: context.integrationId,
                    operationType: op
                });
            }
            const threshold = (_a = context.threshold) !== null && _a !== void 0 ? _a : AuthFailureTracker.DEFAULT_THRESHOLD;
            logger_service_1.logger.warn(`AuthFailureTracker: auth failure recorded for ${context.integrationName} [${op}]`, {
                userId: context.userId,
                integrationId: context.integrationId,
                operationType: op,
                count,
                threshold,
                status: lastErrorStatus
            });
            if (count >= threshold) {
                yield AuthFailureTracker.evaluateDeactivation(context, op, count, lastErrorStatus, lastErrorMessage, (options === null || options === void 0 ? void 0 : options.definite) === true, options === null || options === void 0 ? void 0 : options.responseSummary);
            }
            return count;
        });
    }
    /**
     * Bir operasyon kendi esigini astiginda cagrilir.
     * Operasyonu fail-eden-operasyonlar SET'ine ekler ve SET boyutuna gore
     * entegrasyonu pasife cekip cekmeyecegine karar verir.
     */
    static evaluateDeactivation(context_1, operationType_1, failureCount_1, lastErrorStatus_1, lastErrorMessage_1) {
        return __awaiter(this, arguments, void 0, function* (context, operationType, failureCount, lastErrorStatus, lastErrorMessage, definite = false, responseSummary) {
            var _a;
            const failedOpsKey = AuthFailureTracker.getFailedOpsKey(context.userId, context.integrationId, context.settingsId);
            // UC-1268: kesin kimlik sinyali (BaseApiClient.isAuthFailureError) hesap geneli sorundur;
            // yalniz tek operasyon turu cagiran kiracilar (ornegin sadece siparis ceken) da pasife cekilir.
            const deactivationThreshold = definite
                ? 1
                : (_a = context.deactivationOperationThreshold) !== null && _a !== void 0 ? _a : AuthFailureTracker.DEFAULT_DEACTIVATION_OP_THRESHOLD;
            let distinctFailedOps = 0;
            let failedOperations = [];
            try {
                yield redisWrapper_service_1.redisWrapper.client.sAdd(failedOpsKey, String(operationType));
                // SET TTL'ini her tetiklemede yenile (sAdd/EXPIRE atomik degil — kalici key riskini onler).
                yield redisWrapper_service_1.redisWrapper.client.expire(failedOpsKey, AuthFailureTracker.TTL_SECONDS);
                failedOperations = yield redisWrapper_service_1.redisWrapper.client.sMembers(failedOpsKey);
                distinctFailedOps = failedOperations.length;
            }
            catch (redisError) {
                // SET okunamazsa pasiflestirme karari guvenli tarafta kalir: entegrasyon AÇIK tutulur.
                logger_service_1.logger.warn('AuthFailureTracker: failed-ops SET update failed — keeping integration active', {
                    error: redisError.message,
                    userId: context.userId,
                    integrationId: context.integrationId,
                    operationType
                });
                return;
            }
            if (distinctFailedOps >= deactivationThreshold) {
                // Gercek credential-geneli sorun: entegrasyonu pasife cek.
                yield AuthFailureTracker.publishExceededEvent(context, failureCount, lastErrorStatus, lastErrorMessage, failedOperations, responseSummary);
            }
            else {
                // Tek operasyon bozuk: entegrasyon AÇIK kalir, yalnizca o operasyonun devresi acilir.
                logger_service_1.logger.warn(`AuthFailureTracker: operation [${operationType}] threshold exceeded but integration kept ACTIVE ` +
                    `(${distinctFailedOps}/${deactivationThreshold} distinct failing operations)`, {
                    userId: context.userId,
                    integrationId: context.integrationId,
                    integrationName: context.integrationName,
                    operationType,
                    failedOperations,
                    distinctFailedOps,
                    deactivationThreshold
                });
            }
        });
    }
    /**
     * Basarili bir API call sonrasi counter'i sifirla.
     *  - operationType verilirse: YALNIZCA o operasyonun sayacini sifirlar ve SET'ten cikarir.
     *  - operationType verilmezse: TUM operasyon sayaclarini + fail-eden-operasyonlar SET'ini temizler
     *    (entegrasyon pasiflestirme/reaktivasyon sirasinda temiz baslangic icin).
     */
    static reset(userId, integrationId, operationType, settingsId) {
        return __awaiter(this, void 0, void 0, function* () {
            const failedOpsKey = AuthFailureTracker.getFailedOpsKey(userId, integrationId, settingsId);
            try {
                if (operationType) {
                    const key = AuthFailureTracker.getKey(userId, integrationId, operationType, settingsId);
                    const deleted = yield redisWrapper_service_1.redisWrapper.client.del(key);
                    yield redisWrapper_service_1.redisWrapper.client.sRem(failedOpsKey, String(operationType));
                    if (deleted === 1) {
                        logger_service_1.logger.info('AuthFailureTracker: operation counter reset', { userId, integrationId, operationType });
                    }
                    return;
                }
                // Tam reset: TUM operasyon sayaclarini ve SET'in kendisini temizle.
                // UC-1310: SET yalniz esigini ASMIS operasyonlari tutar; esik altindaki sayaclar (orn. 3/5) SET'te
                // yoktur. Yalniz SET uyelerini silmek onlari birakiyordu ve yeniden aktif edilen entegrasyon
                // 24 sa icinde 2 hatayla tekrar pasife dusuyordu. Bu yuzden bilinen tum OperationType degerleri de silinir.
                let members = [];
                try {
                    members = yield redisWrapper_service_1.redisWrapper.client.sMembers(failedOpsKey);
                }
                catch (_a) {
                    members = [];
                }
                const ops = new Set([...Object.values(operation_type_enum_1.OperationType).map(String), ...members]);
                const keysToDelete = Array.from(ops).map((op) => AuthFailureTracker.getKey(userId, integrationId, op, settingsId));
                // Legacy (operasyon-oncesi #521) key'i de temizle — deploy gecisi guvenligi (yalniz kimliksiz sayaclarda var)
                if (!settingsId) {
                    keysToDelete.push(`integration:auth-failures:${userId}:${integrationId}`);
                }
                keysToDelete.push(failedOpsKey);
                const deleted = yield redisWrapper_service_1.redisWrapper.client.del(keysToDelete);
                if (deleted > 0) {
                    logger_service_1.logger.info('AuthFailureTracker: full counter reset', { userId, integrationId, clearedKeys: deleted });
                }
            }
            catch (redisError) {
                logger_service_1.logger.warn('AuthFailureTracker: Redis reset failed', {
                    error: redisError.message,
                    userId,
                    integrationId,
                    operationType
                });
            }
        });
    }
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
    static resetOnReactivation(list) {
        return __awaiter(this, void 0, void 0, function* () {
            let resetCount = 0;
            for (const item of list || []) {
                if ((item === null || item === void 0 ? void 0 : item.reactivated) !== true || item.active !== true || !item.integration || !item.user) {
                    continue;
                }
                yield AuthFailureTracker.reset(item.user, item.integration);
                resetCount++;
            }
            return resetCount;
        });
    }
    /**
     * Mevcut counter degerini oku (debug/UI icin).
     *  - operationType verilirse: o operasyonun sayaci.
     *  - verilmezse: fail-eden tum operasyonlarin sayaclari toplami (best-effort aggregate).
     */
    static get(userId, integrationId, operationType, settingsId) {
        return __awaiter(this, void 0, void 0, function* () {
            try {
                if (operationType) {
                    const key = AuthFailureTracker.getKey(userId, integrationId, operationType, settingsId);
                    const value = yield redisWrapper_service_1.redisWrapper.client.get(key);
                    return value ? parseInt(value, 10) : 0;
                }
                const failedOpsKey = AuthFailureTracker.getFailedOpsKey(userId, integrationId, settingsId);
                const members = yield redisWrapper_service_1.redisWrapper.client.sMembers(failedOpsKey);
                let total = 0;
                for (const op of members) {
                    const value = yield redisWrapper_service_1.redisWrapper.client.get(AuthFailureTracker.getKey(userId, integrationId, op, settingsId));
                    total += value ? parseInt(value, 10) : 0;
                }
                return total;
            }
            catch (_a) {
                return 0;
            }
        });
    }
    /**
     * Threshold asildiginda IntegrationAuthFailureExceeded event'ini Outbox'a yaz.
     * AuthFailureTracker.initialize(connection) servis startup'inda cagrilmamissa
     * uyari log'lar ama exception fırlatmaz (API isteklerini kirmaz).
     */
    static publishExceededEvent(context, failureCount, lastErrorStatus, lastErrorMessage, failedOperations, responseSummary) {
        return __awaiter(this, void 0, void 0, function* () {
            const connection = AuthFailureTracker.connection;
            if (!connection) {
                logger_service_1.logger.error('AuthFailureTracker: not initialized — call AuthFailureTracker.initialize(mongoose.connection) at service startup', {
                    userId: context.userId,
                    integrationId: context.integrationId
                });
                return;
            }
            try {
                const Outbox = (0, outbox_schema_1.createOutboxModel)(connection);
                const outboxEvent = Outbox.build({
                    eventType: subjects_1.Subjects.IntegrationAuthFailureExceeded,
                    payload: Object.assign(Object.assign(Object.assign({ userId: context.userId, integrationId: context.integrationId, integrationName: context.integrationName, failureCount,
                        lastErrorStatus,
                        lastErrorMessage,
                        failedOperations }, (responseSummary ? { lastErrorResponse: responseSummary } : {})), (context.settingsId ? { settingsId: context.settingsId } : {})), { timestamp: new Date() }),
                    status: 'pending'
                });
                yield optimisticLocking_util_1.OptimisticLockingUtil.saveWithRetry(outboxEvent);
                // UC-1302: Sayaclari BURADA, yazan surecin kendi Redis DB'sinde sifirla. Her entegrasyon servisi
                // farkli bir Redis DB'si kullanir (canli: n11 /15, trendyol /9 ...); integration servisinin
                // dinleyicisindeki reset() kendi DB'sine (/0) gider ve bu anahtarlara ulasamaz. Sifirlanmazsa
                // kimlik degismeden yeniden aktif edilen entegrasyon ilk hatada (24 sa TTL boyunca) aninda
                // tekrar pasife duser. Outbox yazimi basarisizsa sayaclar korunur: sonraki hata publish'i yeniden dener.
                yield AuthFailureTracker.reset(context.userId, context.integrationId, undefined, context.settingsId);
                logger_service_1.logger.error(`AuthFailureTracker: THRESHOLD EXCEEDED — IntegrationAuthFailureExceeded event queued`, {
                    userId: context.userId,
                    integrationId: context.integrationId,
                    integrationName: context.integrationName,
                    failureCount,
                    lastErrorStatus,
                    failedOperations,
                    lastErrorResponse: responseSummary
                });
            }
            catch (error) {
                logger_service_1.logger.error('AuthFailureTracker: Failed to queue IntegrationAuthFailureExceeded event', {
                    error: error.message,
                    userId: context.userId,
                    integrationId: context.integrationId
                });
            }
        });
    }
}
exports.AuthFailureTracker = AuthFailureTracker;
AuthFailureTracker.DEFAULT_THRESHOLD = 5;
AuthFailureTracker.DEFAULT_DEACTIVATION_OP_THRESHOLD = 2;
AuthFailureTracker.TTL_SECONDS = 86400; // 24 saat
