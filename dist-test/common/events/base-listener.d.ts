import { Message, Stan } from 'node-nats-streaming';
import { Event } from './event.interface';
/** UC-3860: Listener.stop() sonucu. drained=false ise süre doldu ve `inFlight` işleyici beklenmeden kesildi. */
export interface ListenerStopResult {
    drained: boolean;
    inFlight: number;
}
export declare abstract class Listener<T extends Event> {
    abstract subject: T['subject'];
    abstract queueGroupName: string;
    abstract onMessage(data: T['data'], msg: Message): void;
    protected client: Stan;
    protected ackWait: number;
    constructor(client: Stan);
    subscriptionOptions(): import("node-nats-streaming").SubscriptionOptions;
    private activeSubscription;
    private stopRequested;
    private pendingHandlers;
    private stopIdleWaiters;
    private stopPromise;
    private setupConfirmed;
    listen(): void;
    private handlerSettled;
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
    stop(timeoutMs?: number): Promise<ListenerStopResult>;
    /** stan close() geri çağrı almaz: 'closed' olayı beklenir, 2 sn yedek zamanlayıcıyla. */
    private closeActiveSubscription;
    private logUnhandledError;
    parseMessage(msg: Message): any;
}
//# sourceMappingURL=base-listener.d.ts.map