import { EventEmitter } from 'events';
import { Message, Stan } from 'node-nats-streaming';
import { Listener } from '../common/events/base-listener';
import { Subjects } from '../common/events/subjects';
import { logger } from '../services/logger.service';

jest.mock('../services/logger.service', () => ({
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }
}));

/**
 * UC-4570 (INC-2707 B1): abonelik 'error' olayı iki ayrı şey demektir (node-nats-streaming 0.3.2 stan.js):
 *  - 'ready'den ÖNCE (subscribe: geçersiz konu, bağlantı kapalı, istek hatası, sunucu hata yanıtı + inbox kaldırma):
 *    abonelik hiç kurulmadı ya da kalıcı ölü. Süreç ayakta kalırsa pod sağlıklı görünür ama mesaj işlenmez → FATAL.
 *    Fatal = hatayı süreç düzeyine taşı (nextTick'te fırlat): çekirdek servislerde uncaughtException → gracefulShutdown,
 *    entegrasyonlarda Node çökmesi; ikisinde de pod yeniden başlar (#204 öncesi davranış).
 *  - stop() sonrası (closeOrUnsubscribe: BAD_SUBSCRIPTION, CONN_CLOSED, NO_SERVER_SUPPORT, sunucu yanıtı): kapanış hatası,
 *    yalnız loglanır (#204'ün asıl hedefi: SIGTERM kapanışı yarıda kesilmesin).
 *  - 'ready'den SONRA ve stop() yokken (processMsg ayrıştırma hatası): mesaj oluşmadı, ack yok, NATS yeniden teslim eder.
 *    Her bozuk mesajda pod döngüsü olmasın diye yalnız loglanır.
 */
type TestEvent = { subject: Subjects.OrderCreated; data: { id: string } };

class ProbeListener extends Listener<TestEvent> {
    subject: Subjects.OrderCreated = Subjects.OrderCreated;
    queueGroupName = 'uc4570-probe';
    onMessage() { /* test */ }
}

const harness = (closeBehaviour: 'closed' | 'error' = 'closed') => {
    const subscription: any = new EventEmitter();
    subscription.close = jest.fn(() => {
        setImmediate(() => {
            if (closeBehaviour === 'error') subscription.emit('error', new Error('simüle: close yanıtı hata'));
            subscription.emit('closed');
        });
    });
    const options: any = {};
    for (const name of ['setStartWithLastReceived', 'setManualAckMode', 'setAckWait', 'setDurableName']) {
        options[name] = () => options;
    }
    const client = { subscriptionOptions: () => options, subscribe: () => subscription } as unknown as Stan;
    const listener = new ProbeListener(client);
    return { listener, subscription };
};

/** emit('error') çağrısı sırasında process.nextTick'e verilen geri çağrıları yakalar (gerçek çökme olmadan). */
const emitCapturingNextTick = (subscription: EventEmitter, error: unknown) => {
    const captured: Array<() => void> = [];
    const spy = jest.spyOn(process, 'nextTick').mockImplementation(((fn: () => void) => { captured.push(fn); }) as any);
    try {
        subscription.emit('error', error);
    } finally {
        spy.mockRestore();
    }
    return captured;
};

describe('Listener abonelik hatası (UC-4570)', () => {
    beforeEach(() => jest.clearAllMocks());

    it("(a) kapanış sırasında gelen 'error' süreci düşürmez, stop() sonuçlanır", async () => {
        const { listener, subscription } = harness('error');
        listener.listen();
        subscription.emit('ready');

        const nextTickSpy = jest.spyOn(process, 'nextTick');
        const result = await listener.stop();
        const fatalCalls = nextTickSpy.mock.calls.filter(([fn]) => String(fn).includes('throw'));
        nextTickSpy.mockRestore();

        expect(result).toEqual({ drained: true, inFlight: 0 });
        expect(fatalCalls).toHaveLength(0);
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Subscription error'), expect.anything());
    });

    it("(a2) stop() çağrıldıysa 'ready'den önce gelen hata da kapanış hatasıdır: fatal değil", () => {
        const { listener, subscription } = harness();
        listener.listen();
        void listener.stop();

        const captured = emitCapturingNextTick(subscription, new Error('simüle: kapanış hatası'));

        expect(captured).toHaveLength(0);
    });

    it("(b) kapanış dışında, 'ready'den önce gelen abonelik 'error' (kurulum hatası) fatal yola gider", () => {
        const { listener, subscription } = harness();
        listener.listen();
        const original = new Error('simüle: sunucu SubscriptionResponse hatası');

        const captured = emitCapturingNextTick(subscription, original);

        expect(captured).toHaveLength(1);
        let thrown: any;
        try { captured[0](); } catch (error) { thrown = error; }
        expect(thrown).toBeInstanceOf(Error);
        expect(thrown.message).toContain('Subscription setup failed');
        expect(thrown.message).toContain(Subjects.OrderCreated);
        expect(thrown.message).toContain('simüle: sunucu SubscriptionResponse hatası');
        expect(thrown.cause).toBe(original);
        expect(logger.error).toHaveBeenCalled();
    });

    it("(b2) hata Error olmayan bir değerse de fatal yol Error fırlatır", () => {
        const { listener, subscription } = harness();
        listener.listen();

        const captured = emitCapturingNextTick(subscription, 'düz metin hata');

        expect(captured).toHaveLength(1);
        expect(() => captured[0]()).toThrow(/düz metin hata/);
    });

    it("(c) 'ready'den sonra, stop() yokken gelen 'error' (processMsg ayrıştırma hatası) süreci düşürmez; loglanır", () => {
        const { listener, subscription } = harness();
        listener.listen();
        subscription.emit('ready');

        const captured = emitCapturingNextTick(subscription, new Error('simüle: MsgProto ayrıştırma hatası'));

        expect(captured).toHaveLength(0);
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Subscription error'), expect.anything());
    });

    it("(d) 'ready'den sonra gelen hata, kapanış dışında bile fatal olmaz; sonraki stop() normal çalışır", async () => {
        const { listener, subscription } = harness();
        listener.listen();
        subscription.emit('ready');
        expect(emitCapturingNextTick(subscription, new Error('simüle'))).toHaveLength(0);

        await expect(listener.stop()).resolves.toEqual({ drained: true, inFlight: 0 });
        expect(subscription.close).toHaveBeenCalledTimes(1);
    });
});
