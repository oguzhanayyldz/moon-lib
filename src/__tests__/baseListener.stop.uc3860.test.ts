import { EventEmitter } from 'events';
import { Message, Stan } from 'node-nats-streaming';
import { Listener } from '../common/events/base-listener';
import { Subjects } from '../common/events/subjects';

jest.mock('../services/logger.service', () => ({
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }
}));

/**
 * UC-3860 (UC-2090 sarmalının kütüphaneye taşınması, RV2426-5): Listener.stop() yeni mesajı keser, süren işleyicinin
 * ack'ine izin verir ve aboneliği EN SON kapatır (node-nats-streaming'de kapalı abonelikte ack sessizce düşer: RV2426-1).
 * Testler sahte/bellek içi abonelik kullanır; NATS'a bağlanılmaz.
 */
type TestEvent = { subject: Subjects.OrderCreated; data: { id: string } };

class ProbeListener extends Listener<TestEvent> {
    subject: Subjects.OrderCreated = Subjects.OrderCreated;
    queueGroupName = 'uc3860-probe';
    constructor (client: Stan, private readonly handler: (data: TestEvent['data'], msg: Message) => void | Promise<void>) {
        super(client);
    }
    onMessage(data: TestEvent['data'], msg: Message) {
        return this.handler(data, msg);
    }
}

const harness = (handler: (data: TestEvent['data'], msg: Message) => void | Promise<void>) => {
    const events: string[] = [];
    const subscription: any = new EventEmitter();
    subscription.close = jest.fn(() => {
        events.push('close');
        setImmediate(() => subscription.emit('closed'));
    });
    const options: any = {};
    for (const name of ['setStartWithLastReceived', 'setManualAckMode', 'setAckWait', 'setDurableName']) {
        options[name] = () => options;
    }
    const client = { subscriptionOptions: () => options, subscribe: () => subscription } as unknown as Stan;
    const listener = new ProbeListener(client, handler);
    const message = (id: string) => ({
        getData: () => JSON.stringify({ id }),
        getSequence: () => 1,
        ack: jest.fn(() => { events.push(`ack:${id}`); })
    }) as unknown as Message & { ack: jest.Mock };
    return { listener, subscription, message, events };
};

const flush = () => new Promise(resolve => setImmediate(resolve));

describe('Listener.stop (UC-3860)', () => {
    it('stop() sonrası gelen yeni mesaj işleyiciye ulaşmaz ve ack\'lenmez', async () => {
        const handler = jest.fn();
        const { listener, subscription, message } = harness(handler);
        listener.listen();

        await listener.stop();
        const late = message('late');
        subscription.emit('message', late);
        await flush();

        expect(handler).not.toHaveBeenCalled();
        expect(late.ack).not.toHaveBeenCalled();
    });

    it('stop() süren işleyiciyi bekler: ack gider, abonelik ack\'ten SONRA kapanır', async () => {
        let finish: () => void = () => undefined;
        const { listener, subscription, message, events } = harness(async (data, msg) => {
            await new Promise<void>(resolve => { finish = resolve; });
            msg.ack();
        });
        listener.listen();
        subscription.emit('message', message('busy'));
        await flush();

        let stopped = false;
        const stopPromise = listener.stop(5_000).then(result => { stopped = true; return result; });
        await flush();
        expect(stopped).toBe(false);
        expect(subscription.close).not.toHaveBeenCalled();

        finish();
        const result = await stopPromise;

        expect(result).toEqual({ drained: true, inFlight: 0 });
        expect(events).toEqual(['ack:busy', 'close']);
    });

    it('süre dolunca süren işe rağmen döner, drained=false verir ve aboneliği kapatır', async () => {
        const { listener, subscription, message } = harness(() => new Promise<void>(() => undefined));
        listener.listen();
        subscription.emit('message', message('stuck'));
        await flush();

        const result = await listener.stop(20);

        expect(result).toEqual({ drained: false, inFlight: 1 });
        expect(subscription.close).toHaveBeenCalledTimes(1);
    });

    it('tekrar çağrı aynı sözü döner, abonelik bir kez kapanır', async () => {
        const { listener, subscription } = harness(jest.fn());
        listener.listen();

        const first = listener.stop();
        const second = listener.stop();

        expect(second).toBe(first);
        await first;
        expect(subscription.close).toHaveBeenCalledTimes(1);
    });

    it('listen() çağrılmadan stop() hata vermeden çözülür', async () => {
        const { listener } = harness(jest.fn());

        await expect(listener.stop()).resolves.toEqual({ drained: true, inFlight: 0 });
    });

    // INC-204 (DÜŞÜK, mutasyon c): reddeden işleyici sayacı düşürmeli; yoksa stop() süre dolana dek bekler ve drained=false döner
    it('reddeden işleyici sayacı düşürür: stop() beklemeden drained=true döner', async () => {
        const { listener, subscription, message } = harness(() => Promise.reject(new Error('simüle: işleyici reddetti')));
        listener.listen();
        subscription.emit('message', message('boom'));
        await flush();

        const result = await listener.stop(5_000);

        expect(result).toEqual({ drained: true, inFlight: 0 });
    });

    // INC-204 (ORTA): abonelik 'error' olayı dinleyicisiz yakalanmamış istisna olur ve kapanışı yarıda keser
    it("abonelik 'error' olayı yakalanır (istisna fırlatmaz) ve loglanır", async () => {
        const { listener, subscription } = harness(jest.fn());
        listener.listen();
        subscription.emit('ready'); // UC-4570: 'ready' öncesi hata kurulum hatasıdır (fatal); bu test ready sonrası yolu kilitler

        expect(subscription.listenerCount('error')).toBeGreaterThan(0);
        expect(() => subscription.emit('error', new Error('simüle: close yanıtı hata'))).not.toThrow();
        await listener.stop();
    });

    // INC-204 (ENGEL): moon Trendyol dinleyicisi aynı adlı private alanlar taşıyor (UC-2090). Taban adı çakışırsa bu dosya TS2415 ile
    // DERLENMEZ (ts-jest tip denetler) → test kırmızı. Alan adları trendyolCommand.listener.ts:190-194'ten birebir.
    it('moon alt sınıflarının private alan adlarıyla çakışmaz (derleme zamanı kilidi)', () => {
        class TrendyolShapeListener extends Listener<TestEvent> {
            subject: Subjects.OrderCreated = Subjects.OrderCreated;
            queueGroupName = 'uc3860-shape';
            private subscription: { close: () => void } | null = null;
            private draining = false;
            private inFlight = 0;
            private idleWaiters: Array<() => void> = [];
            private drainPromise: Promise<unknown> | null = null;
            onMessage() { return [this.subscription, this.draining, this.inFlight, this.idleWaiters, this.drainPromise]; }
        }
        const { listener } = harness(jest.fn());
        expect(new TrendyolShapeListener({} as Stan)).toBeInstanceOf(Listener);
        expect(listener).toBeInstanceOf(Listener);
    });

    it('geriye uyumlu: stop() çağrılmayan listener mesajı eskisi gibi işler', async () => {
        const seen: string[] = [];
        const { listener, subscription, message } = harness((data) => { seen.push(data.id); });
        listener.listen();

        subscription.emit('message', message('ok'));

        expect(seen).toEqual(['ok']);
        expect(subscription.close).not.toHaveBeenCalled();
    });
});
