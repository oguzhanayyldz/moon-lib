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
exports.Listener = void 0;
const logger_service_1 = require("../../services/logger.service");
class Listener {
    constructor(client) {
        this.ackWait = 5 * 1000;
        // UC-3860: stop() durumu. Adlar bilerek özgün: servis alt sınıfları `subscription`, `draining`, `inFlight`,
        // `drainPromise`, `idleWaiters` gibi adları zaten kullanıyor (UC-2090 sarmalı: Trendyol `idleWaiters`); aynı adlı private
        // üye TS2415 doğurur (INC-204 ENGEL). Tabandaki her ad bu yüzden `stop` önekli/özgün; kilidi baseListener.stop testi tutar.
        this.activeSubscription = null;
        this.stopRequested = false;
        this.pendingHandlers = 0;
        this.stopIdleWaiters = [];
        this.stopPromise = null;
        // UC-4570: sunucu abonelik isteğini onayladı mı ('ready'). Ad bilerek özgün (TS2415 çakışma kuralı, yukarıya bak).
        this.setupConfirmed = false;
        this.client = client;
    }
    subscriptionOptions() {
        return this.client
            .subscriptionOptions()
            .setStartWithLastReceived()
            .setManualAckMode(true)
            .setAckWait(this.ackWait)
            .setDurableName(this.queueGroupName);
    }
    listen() {
        const subscription = this.client.subscribe(this.subject, this.queueGroupName, this.subscriptionOptions());
        this.activeSubscription = subscription;
        // `on` (once değil): servis/kütüphane testlerindeki sahte abonelikler yalnız on() sunar.
        subscription.on('ready', () => { this.setupConfirmed = true; });
        // INC-204 (ORTA): node-nats-streaming close/unsubscribe'ın sunucu hata yanıtını async geri çağrıda 'error' olayı olarak
        // yayar; dinleyici yoksa yakalanmamış istisnaya döner ve SIGTERM kapanışı yarıda kalır. Kapanış hatası yalnız loglanır.
        // UC-4570 (INC-2707 B1): ama 'error' her zaman kapanış hatası değildir (stan.js 0.3.2):
        //  - 'ready'den ÖNCE (subscribe: geçersiz konu, bağlantı kapalı, istek hatası, sunucu hata yanıtı → inbox kaldırılır):
        //    abonelik kalıcı ölüdür, yeniden kurma yolu yoktur. Yalnız loglanırsa pod sağlıklı görünür, mesaj sessizce işlenmez.
        //    Bu yüzden #204 öncesi davranışa dönülür: hata süreç düzeyine taşınır (çekirdek servislerde uncaughtException →
        //    gracefulShutdown, entegrasyonlarda çökme; pod yeniden başlar, abonelik yeniden kurulur).
        //  - stop() sonrası: kapanış hatası, yalnız loglanır.
        //  - 'ready'den sonra, stop() yokken (processMsg ayrıştırma hatası): mesaj oluşmadı, ack yok, NATS yeniden teslim eder;
        //    her bozuk mesajda pod döngüsü olmasın diye yalnız loglanır.
        subscription.on('error', (error) => {
            const message = error instanceof Error ? error.message : String(error);
            logger_service_1.logger.error(`Subscription error in ${this.constructor.name} for ${this.subject}`, { error: message });
            if (this.stopRequested || this.setupConfirmed)
                return;
            // nextTick: 'error' emit çağrısının içinden değil, çağıran akıştan bağımsız yakalanmamış istisna olarak yükselsin.
            const fatal = new Error(`Subscription setup failed in ${this.constructor.name} for ${this.subject}: ${message}`);
            fatal.cause = error;
            process.nextTick(() => { throw fatal; });
        });
        subscription.on('message', (msg) => {
            // UC-3860: stop() sonrası gelen mesaj işlenmez ve ack'lenmez; abonelik kapanınca NATS başka üyeye/yeniden teslim eder.
            if (this.stopRequested) {
                logger_service_1.logger.warn(`Message received after stop() in ${this.constructor.name} for ${this.subject}, not processed (NATS will redeliver)`);
                return;
            }
            // Hata yakalanmazsa olay döngüsüne (ayrıştırma) ya da unhandledRejection'a (async onMessage) düşer:
            // servisler çöker ya da kapanır (UC-835). Mesaj ack'lenmez, NATS yeniden teslim eder.
            let result;
            try {
                const parsedData = this.parseMessage(msg);
                result = this.onMessage(parsedData, msg);
            }
            catch (error) {
                this.logUnhandledError(msg, error);
                return;
            }
            if (result instanceof Promise) {
                this.pendingHandlers++;
                result
                    .catch(error => this.logUnhandledError(msg, error))
                    .finally(() => this.handlerSettled());
            }
        });
    }
    handlerSettled() {
        this.pendingHandlers--;
        if (this.pendingHandlers === 0) {
            const waiters = this.stopIdleWaiters;
            this.stopIdleWaiters = [];
            waiters.forEach(wake => wake());
        }
    }
    /**
     * UC-3860: kalıcı kapanış API'si (SIGTERM drain). Sırası:
     * 1) yeni mesaj işlemeyi keser (sonradan gelen ack'siz kalır, NATS yeniden teslim eder);
     * 2) süren (async) işleyicileri en çok `timeoutMs` bekler: işin kendi ack'i gidebilsin;
     * 3) aboneliği EN SON kapatır. node-nats-streaming'de `Subscription.close()` hemen "kapalı" sayılır ve kapalı
     *    abonelikte `msg.ack()` sessizce düşer (RV2426-1), bu yüzden kapatma beklemenin ardından gelir.
     * Süre dolarsa süren işi beklemeden döner (`drained: false`); kilit TTL'i ve yeniden teslim devralır.
     * Tekrar çağrı aynı sözü döner. `listen()` çağrılmadıysa hemen çözülür. Bağlantıyı KAPATMAZ (çağıran kapatır).
     * Senkron onMessage'ler zaten dönüşte biter, yalnız Promise dönen işleyiciler sayılır.
     */
    stop(timeoutMs = 30000) {
        if (this.stopPromise)
            return this.stopPromise;
        this.stopRequested = true;
        this.stopPromise = (() => __awaiter(this, void 0, void 0, function* () {
            if (this.pendingHandlers > 0) {
                logger_service_1.logger.info(`Stopping ${this.constructor.name}: waiting for in-flight handlers`, { inFlight: this.pendingHandlers, timeoutMs });
                yield new Promise(resolve => {
                    var _a;
                    const timer = setTimeout(resolve, timeoutMs);
                    (_a = timer.unref) === null || _a === void 0 ? void 0 : _a.call(timer);
                    this.stopIdleWaiters.push(() => { clearTimeout(timer); resolve(); });
                });
            }
            const result = { drained: this.pendingHandlers === 0, inFlight: this.pendingHandlers };
            if (!result.drained) {
                logger_service_1.logger.error(`Stop timeout in ${this.constructor.name}: in-flight handlers will be cut (redelivery takes over)`, result);
            }
            yield this.closeActiveSubscription();
            return result;
        }))();
        return this.stopPromise;
    }
    /** stan close() geri çağrı almaz: 'closed' olayı beklenir, 2 sn yedek zamanlayıcıyla. */
    closeActiveSubscription() {
        return new Promise(resolve => {
            var _a;
            const sub = this.activeSubscription;
            if (!sub)
                return resolve();
            const timer = setTimeout(resolve, 2000);
            (_a = timer.unref) === null || _a === void 0 ? void 0 : _a.call(timer);
            const done = () => { clearTimeout(timer); resolve(); };
            try {
                sub.once('closed', done);
                sub.close();
            }
            catch (error) {
                logger_service_1.logger.warn(`Subscription close failed during stop() in ${this.constructor.name}`, { error: error instanceof Error ? error.message : String(error) });
                done();
            }
        });
    }
    logUnhandledError(msg, error) {
        var _a;
        logger_service_1.logger.error(`Unhandled error in ${this.constructor.name} for ${this.subject} (seq: ${(_a = msg.getSequence) === null || _a === void 0 ? void 0 : _a.call(msg)}), message not acked, NATS will redeliver:`, error);
    }
    parseMessage(msg) {
        const data = msg.getData();
        const parsed = typeof data === 'string'
            ? JSON.parse(data)
            : JSON.parse(data.toString('utf8'));
        return parsed;
    }
}
exports.Listener = Listener;
