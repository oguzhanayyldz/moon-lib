/**
 * UC-1979 — RetryableListener kilit anahtarı servis (queue group) kapsamlıdır.
 * Paylaşılan Redis DB'de (DB 10'u ~10 servis paylaşıyor) yayın olaylarını (UserIntegrationSettings gibi)
 * birden çok servis aynı eventId ile işler. Eski anahtar `lock:<subject>:<eventId>` servis adı taşımadığı için
 * bir servisin kilidi diğerini "Lock acquisition failed" ile yeniden teslime düşürüyordu (gecikme).
 * Redis bellek içi sahte, NATS ve Mongo sahte.
 */
import { RetryableListener } from '../events/retryableListener';
import { Event, Subjects } from '../common';
import { redisWrapper } from '../services/redisWrapper.service';
import { InMemoryRedis } from '../test/fakes/inMemoryRedis';
import { createDeadLetterStore, createFakeMessage, createFakeStan, wasAcked } from '../test/fakes/eventDeliveryHarness';
import { envScopedKey } from '../utils/redisEnvScope.util';

jest.mock('../services/redisWrapper.service', () => {
    const { InMemoryRedis: Redis } = jest.requireActual('../test/fakes/inMemoryRedis');
    return { redisWrapper: { client: new Redis() } };
});

jest.mock('../services/logger.service', () => ({
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }
}));

jest.mock('../metrics/EventMetrics', () => ({
    EventMetrics: {
        eventProcessingDuration: { observe: jest.fn() },
        eventProcessingTotal: { inc: jest.fn() },
        eventRetryTotal: { inc: jest.fn() },
        eventDlqTotal: { inc: jest.fn() },
        eventDuplicateKeyTotal: { inc: jest.fn() },
        eventDlqWriteErrorTotal: { inc: jest.fn() },
        eventDlqReplayTotal: { inc: jest.fn() },
        eventPermanentErrorTotal: { inc: jest.fn() },
        retryableListenerStuckTotal: { inc: jest.fn() },
    }
}));

interface SettingsEvent extends Event {
    subject: Subjects.UserIntegrationSettings;
    data: { id: string };
}

const payload: SettingsEvent['data'] = { id: 'uis-1' };

class SettingsListener extends RetryableListener<SettingsEvent> {
    subject: Subjects.UserIntegrationSettings = Subjects.UserIntegrationSettings;
    processed = 0;
    work: () => Promise<void> = async () => undefined;

    constructor(public queueGroupName: string) {
        super(createFakeStan().client, { lockRenewIntervalMs: 0 }, createDeadLetterStore().connection);
    }

    protected async processEvent(): Promise<void> {
        await this.work();
        this.processed += 1;
    }

    protected getEventId(data: SettingsEvent['data']): string {
        return data.id;
    }

    keyFor(eventId: string): string {
        return this.lockKeyFor(eventId);
    }
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

beforeEach(() => {
    jest.clearAllMocks();
    (redisWrapper.client as unknown as InMemoryRedis).flushAll();
});

describe('UC-1979 servis kapsamlı kilit', () => {
    it('iki servis aynı yayın olayını eşzamanlı işler; biri diğerini yeniden teslime düşürmez', async () => {
        const invoice = new SettingsListener('invoice-service');
        const shipment = new SettingsListener('shipment-service');
        invoice.work = () => sleep(150);
        const invoiceMsg = createFakeMessage(payload, 1);
        const shipmentMsg = createFakeMessage(payload, 1);

        const running = invoice.onMessage(payload, invoiceMsg);
        await sleep(20); // invoice kilidi tutuyor
        await shipment.onMessage(payload, shipmentMsg);
        await running;

        expect({
            invoice: { processed: invoice.processed, acked: wasAcked(invoiceMsg) },
            shipment: { processed: shipment.processed, acked: wasAcked(shipmentMsg) },
        }).toEqual({
            invoice: { processed: 1, acked: true },
            shipment: { processed: 1, acked: true },
        });
    });

    it('aynı servis içinde kilit hâlâ tekil: ikinci teslim ilk işlem sürerken işlenmez', async () => {
        const a = new SettingsListener('invoice-service');
        const b = new SettingsListener('invoice-service');
        a.work = () => sleep(150);
        const running = a.onMessage(payload, createFakeMessage(payload, 1));
        await sleep(20);
        // Aynı NATS mesajının (aynı sıra) aynı kuyruk grubunda yeniden teslimi: sahip işlerken işlenmez, ack'lenmez.
        const redelivery = createFakeMessage(payload, 1);
        await b.onMessage(payload, redelivery);
        await running;

        expect({ a: a.processed, b: b.processed, redeliveryAcked: wasAcked(redelivery) }).toEqual({ a: 1, b: 0, redeliveryAcked: false });
    });

    it('anahtar biçimi: lock:<queueGroup>:<subject>:<eventId>, ortam kapsamlı', () => {
        expect(new SettingsListener('invoice-service').keyFor('e1'))
            .toBe(envScopedKey(`lock:invoice-service:${Subjects.UserIntegrationSettings}:e1`));
    });
});
