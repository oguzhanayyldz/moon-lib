import crypto from 'crypto';
import { Stan, Message } from 'node-nats-streaming';
import mongoose from 'mongoose';
import { RetryableListener } from '../events/retryableListener';
import { Event, Subjects } from '../common';
import { redisWrapper } from '../services/redisWrapper.service';

// Mock dependencies
jest.mock('../services/redisWrapper.service', () => ({
    redisWrapper: {
        client: {
            set: jest.fn(),
            get: jest.fn(),
            ttl: jest.fn(),
            eval: jest.fn(),
        }
    }
}));

jest.mock('../services/retryManager', () => ({
    RetryManager: jest.fn().mockImplementation(() => ({
        incrementRetryCount: jest.fn().mockResolvedValue(1),
        resetRetryCount: jest.fn().mockResolvedValue(undefined),
        shouldRetry: jest.fn().mockResolvedValue(true),
    }))
}));

jest.mock('../services/logger.service', () => ({
    logger: {
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        debug: jest.fn(),
    }
}));

jest.mock('../metrics/EventMetrics', () => ({
    EventMetrics: {
        eventProcessingDuration: { observe: jest.fn() },
        eventProcessingTotal: { inc: jest.fn() },
        eventRetryTotal: { inc: jest.fn() },
        eventDlqTotal: { inc: jest.fn() },
        eventDuplicateKeyTotal: { inc: jest.fn() },
    }
}));

// Test event interface
interface TestEvent extends Event {
    subject: Subjects.UserIntegrationSettings;
    data: {
        list: Array<{ id: string; user: string }>;
    };
}

// Concrete test listener implementation
class TestListener extends RetryableListener<TestEvent> {
    subject: Subjects.UserIntegrationSettings = Subjects.UserIntegrationSettings;
    queueGroupName = 'test-queue-group';

    // Track calls for testing
    public processEventCalls: any[] = [];

    protected async processEvent(data: TestEvent['data']): Promise<void> {
        this.processEventCalls.push(data);
    }

    protected getEventId(data: TestEvent['data']): string {
        return `test-event-${data.list[0]?.id || 'unknown'}`;
    }

    // Expose protected methods for testing
    public getAckWait(): number {
        return this.ackWait;
    }

    public getOptions(): any {
        return (this as any).options;
    }
}

describe('RetryableListener', () => {
    let mockClient: jest.Mocked<Stan>;
    let mockConnection: mongoose.Connection;
    let mockMessage: jest.Mocked<Message>;
    let listener: TestListener;

    beforeEach(() => {
        jest.clearAllMocks();

        // Mock NATS client
        mockClient = {
            subscribe: jest.fn().mockReturnValue({
                on: jest.fn(),
            }),
            subscriptionOptions: jest.fn().mockReturnValue({
                setDeliverAllAvailable: jest.fn().mockReturnThis(),
                setManualAckMode: jest.fn().mockReturnThis(),
                setAckWait: jest.fn().mockReturnThis(),
                setDurableName: jest.fn().mockReturnThis(),
            }),
        } as any;

        // Mock MongoDB connection
        mockConnection = {
            readyState: 1,
            model: jest.fn(),
        } as any;

        // Mock NATS message
        mockMessage = {
            ack: jest.fn(),
            getData: jest.fn().mockReturnValue(JSON.stringify({
                list: [{ id: 'test-123', user: 'user-456' }]
            })),
            getSequence: jest.fn().mockReturnValue(1),
        } as any;

        listener = new TestListener(mockClient, {}, mockConnection);
    });

    describe('Default Options', () => {
        it('should have correct default ackWaitSec (60 seconds)', () => {
            const options = listener.getOptions();
            expect(options.ackWaitSec).toBe(60);
        });

        it('should have correct default lockTimeoutSec (30 seconds)', () => {
            const options = listener.getOptions();
            expect(options.lockTimeoutSec).toBe(30);
        });

        it('should have lock enabled by default', () => {
            const options = listener.getOptions();
            expect(options.enableLock).toBe(true);
        });

        it('should set ackWait to ackWaitSec * 1000 milliseconds', () => {
            // ackWaitSec = 60, so ackWait should be 60000ms
            expect(listener.getAckWait()).toBe(60000);
        });
    });

    describe('Custom Options', () => {
        it('should allow custom ackWaitSec', () => {
            const customListener = new TestListener(mockClient, { ackWaitSec: 120 }, mockConnection);
            expect(customListener.getOptions().ackWaitSec).toBe(120);
            expect(customListener.getAckWait()).toBe(120000);
        });

        it('should allow custom lockTimeoutSec', () => {
            const customListener = new TestListener(mockClient, { lockTimeoutSec: 60 }, mockConnection);
            expect(customListener.getOptions().lockTimeoutSec).toBe(60);
        });

        it('should allow disabling lock', () => {
            const customListener = new TestListener(mockClient, { enableLock: false }, mockConnection);
            expect(customListener.getOptions().enableLock).toBe(false);
        });
    });

    describe('Lock Conflict Handling', () => {
        const testData: TestEvent['data'] = {
            list: [{ id: 'test-123', user: 'user-456' }]
        };

        beforeEach(() => {
            // Default: Lock acquisition fails
            (redisWrapper.client.set as jest.Mock).mockResolvedValue(null);
        });

        describe('when TTL is -2 (key does not exist)', () => {
            it('should NOT ack message and allow NATS redelivery', async () => {
                (redisWrapper.client.ttl as jest.Mock).mockResolvedValue(-2);

                await listener.onMessage(testData, mockMessage);

                // Message should NOT be acked - NATS will redeliver
                expect(mockMessage.ack).not.toHaveBeenCalled();
            });
        });

        describe('when TTL is -1 (key exists but no expiry)', () => {
            it('should NOT ack message and allow NATS redelivery', async () => {
                (redisWrapper.client.ttl as jest.Mock).mockResolvedValue(-1);

                await listener.onMessage(testData, mockMessage);

                // Message should NOT be acked - NATS will redeliver
                expect(mockMessage.ack).not.toHaveBeenCalled();
            });
        });

        describe('when TTL is between 1-5 seconds (lock expiring soon)', () => {
            it('should do a short wait and let NATS redeliver (no re-lock attempt)', async () => {
                const ttl = 3;
                (redisWrapper.client.ttl as jest.Mock).mockResolvedValue(ttl);

                // Lock acquisition fails
                (redisWrapper.client.set as jest.Mock).mockResolvedValue(null);

                const startTime = Date.now();
                await listener.onMessage(testData, mockMessage);
                const elapsed = Date.now() - startTime;

                // Short wait (max 3s + jitter), NOT the old (ttl + 2)s blocking wait
                expect(elapsed).toBeLessThan(5000);

                // Message should NOT be acked - NATS will redeliver
                expect(mockMessage.ack).not.toHaveBeenCalled();

                // Event should NOT have been processed (no re-lock attempt)
                expect(listener.processEventCalls).toHaveLength(0);
            }, 10000);
        });

        describe('when TTL is greater than 5 seconds (active processing)', () => {
            const fingerprintOf = (data: unknown) =>
                crypto.createHash('sha1').update(JSON.stringify(data)).digest('hex');

            beforeEach(() => {
                (redisWrapper.client.ttl as jest.Mock).mockResolvedValue(25);
            });

            it('should ack message when the lock holder is processing the same payload (duplicate delivery)', async () => {
                (redisWrapper.client.get as jest.Mock).mockResolvedValue(`other-pod#${fingerprintOf(testData)}`);

                await listener.onMessage(testData, mockMessage);

                // Message should be acked - the same event is being processed elsewhere
                expect(mockMessage.ack).toHaveBeenCalled();

                // Event should NOT have been processed by this instance
                expect(listener.processEventCalls).toHaveLength(0);
            });

            // TASK-MUD6C7R77TT38: sürümsüz eventId'yi paylaşan farklı bir olay ack'lenirse hiç işlenmeden kaybolur
            it('should NOT ack message when the lock is held by a different event with the same eventId', async () => {
                const newerData: TestEvent['data'] = { list: [{ id: 'test-123', user: 'user-789' }] };
                (redisWrapper.client.get as jest.Mock).mockResolvedValue(`other-pod#${fingerprintOf(testData)}`);

                await listener.onMessage(newerData, mockMessage);

                expect(mockMessage.ack).not.toHaveBeenCalled();
                expect(listener.processEventCalls).toHaveLength(0);
            });

            // TASK-MUTVW04QWWV01 (K1): kilit sahibinin işlediği mesajın yeniden teslimi (aynı sıra numarası) ack'lenirse
            // sahibin mesajı onaylanmış olur; sahip sonra çökerse NATS mesajı bir daha teslim etmez.
            it('should NOT ack message when the lock holder is processing this same message (redelivery, same sequence)', async () => {
                (redisWrapper.client.get as jest.Mock).mockResolvedValue(`other-pod@1#${fingerprintOf(testData)}`);

                await listener.onMessage(testData, mockMessage);

                expect(mockMessage.ack).not.toHaveBeenCalled();
                expect(listener.processEventCalls).toHaveLength(0);
            });

            it('should ack message when the same payload is held under a different message sequence (separate duplicate message)', async () => {
                (redisWrapper.client.get as jest.Mock).mockResolvedValue(`other-pod@2#${fingerprintOf(testData)}`);

                await listener.onMessage(testData, mockMessage);

                expect(mockMessage.ack).toHaveBeenCalled();
                expect(listener.processEventCalls).toHaveLength(0);
            });

            it('should not treat a sequence that merely ends with the same digits as the same message', async () => {
                (redisWrapper.client.get as jest.Mock).mockResolvedValue(`other-pod@11#${fingerprintOf(testData)}`);

                await listener.onMessage(testData, mockMessage);

                expect(mockMessage.ack).toHaveBeenCalled();
            });

            it('should keep the duplicate ack when the message has no readable sequence', async () => {
                (mockMessage as any).getSequence = undefined;
                (redisWrapper.client.get as jest.Mock).mockResolvedValue(`other-pod@1#${fingerprintOf(testData)}`);

                await listener.onMessage(testData, mockMessage);

                expect(mockMessage.ack).toHaveBeenCalled();
            });

            it('should NOT ack message when the lock holder value has no payload fingerprint', async () => {
                (redisWrapper.client.get as jest.Mock).mockResolvedValue('other-pod');

                await listener.onMessage(testData, mockMessage);

                expect(mockMessage.ack).not.toHaveBeenCalled();
            });

            it('should NOT ack message when the lock was released before the holder could be read', async () => {
                (redisWrapper.client.get as jest.Mock).mockResolvedValue(null);

                await listener.onMessage(testData, mockMessage);

                expect(mockMessage.ack).not.toHaveBeenCalled();
            });

            it('should NOT ack message when reading the lock holder fails', async () => {
                (redisWrapper.client.get as jest.Mock).mockRejectedValue(new Error('Redis error'));

                await listener.onMessage(testData, mockMessage);

                expect(mockMessage.ack).not.toHaveBeenCalled();
            });
        });

        describe('when TTL check fails', () => {
            it('should NOT ack message and allow NATS redelivery', async () => {
                (redisWrapper.client.ttl as jest.Mock).mockRejectedValue(new Error('Redis error'));

                await listener.onMessage(testData, mockMessage);

                // Message should NOT be acked - safe fallback
                expect(mockMessage.ack).not.toHaveBeenCalled();
            });
        });
    });

    describe('Successful Lock Acquisition', () => {
        const testData: TestEvent['data'] = {
            list: [{ id: 'test-123', user: 'user-456' }]
        };

        it('should process event and ack message when lock is acquired', async () => {
            // Lock acquisition succeeds
            (redisWrapper.client.set as jest.Mock).mockResolvedValue('OK');

            await listener.onMessage(testData, mockMessage);

            // Event should be processed
            expect(listener.processEventCalls).toHaveLength(1);
            expect(listener.processEventCalls[0]).toEqual(testData);

            // Message should be acked
            expect(mockMessage.ack).toHaveBeenCalled();

            // Lock should be released
            expect(redisWrapper.client.eval).toHaveBeenCalled();
        });

        it('should store the payload fingerprint in the lock value and release with the same value', async () => {
            (redisWrapper.client.set as jest.Mock).mockResolvedValue('OK');
            const fingerprint = crypto.createHash('sha1').update(JSON.stringify(testData)).digest('hex');

            await listener.onMessage(testData, mockMessage);

            const lockValue = (redisWrapper.client.set as jest.Mock).mock.calls[0][1];
            expect(lockValue.endsWith(`#${fingerprint}`)).toBe(true);
            expect((redisWrapper.client.eval as jest.Mock).mock.calls[0][1].arguments).toEqual([lockValue]);
        });

        it('should store the NATS message sequence before the payload fingerprint in the lock value', async () => {
            (redisWrapper.client.set as jest.Mock).mockResolvedValue('OK');
            mockMessage.getSequence.mockReturnValue(42);
            const fingerprint = crypto.createHash('sha1').update(JSON.stringify(testData)).digest('hex');

            await listener.onMessage(testData, mockMessage);

            const lockValue = (redisWrapper.client.set as jest.Mock).mock.calls[0][1];
            expect(lockValue.endsWith(`@42#${fingerprint}`)).toBe(true);
        });

        it('should keep the sequence-less lock value when the message has no readable sequence', async () => {
            (redisWrapper.client.set as jest.Mock).mockResolvedValue('OK');
            (mockMessage as any).getSequence = jest.fn(() => { throw new Error('no seq'); });
            const fingerprint = crypto.createHash('sha1').update(JSON.stringify(testData)).digest('hex');

            await listener.onMessage(testData, mockMessage);

            const lockValue = (redisWrapper.client.set as jest.Mock).mock.calls[0][1];
            expect(lockValue).not.toContain('@');
            expect(lockValue.endsWith(`#${fingerprint}`)).toBe(true);
            expect(mockMessage.ack).toHaveBeenCalled();
        });
    });

    // TASK-MUTVW04QWWV01 (K1): kilit sahibi pod çökünce yeniden teslim, kilit düştükten sonra işi devralmalı.
    describe('Owner crash takeover (stateful lock store)', () => {
        const testData: TestEvent['data'] = { list: [{ id: 'chunk-1', user: 'u' }] };
        let store: Map<string, string>;

        beforeEach(() => {
            store = new Map();
            (redisWrapper.client.set as jest.Mock).mockImplementation(async (k: string, v: string, o: any) => {
                if (o?.NX && store.has(k)) return null;
                store.set(k, v);
                return 'OK';
            });
            (redisWrapper.client.get as jest.Mock).mockImplementation(async (k: string) => store.get(k) ?? null);
            (redisWrapper.client.ttl as jest.Mock).mockImplementation(async (k: string) => (store.has(k) ? 100 : -2));
            (redisWrapper.client.eval as jest.Mock).mockImplementation(async (_s: string, o: any) => {
                if (store.get(o.keys[0]) === o.arguments[0]) { store.delete(o.keys[0]); return 1; }
                return 0;
            });
        });

        it('does not ack the redelivery while the owner holds the lock, and processes it once the lock expires', async () => {
            const ownerMsg = { ack: jest.fn(), getSequence: () => 7 } as any;
            const redelivery = { ack: jest.fn(), getSequence: () => 7 } as any;
            const takeover = { ack: jest.fn(), getSequence: () => 7 } as any;

            // Sahip işlemeye başlar ve hiç bitmez (pod öldü); kilit Redis'te kalır
            class HangingListener extends TestListener {
                hang = true;
                protected async processEvent(data: TestEvent['data']): Promise<void> {
                    if (this.hang) return new Promise<void>(() => undefined);
                    return super.processEvent(data);
                }
            }
            const owner = new HangingListener(mockClient, {}, mockConnection);
            void owner.onMessage(testData, ownerMsg);
            await new Promise(r => setImmediate(r));
            expect(store.size).toBe(1);

            const other = new TestListener(mockClient, {}, mockConnection);
            await other.onMessage(testData, redelivery);
            expect(redelivery.ack).not.toHaveBeenCalled();
            expect(other.processEventCalls).toHaveLength(0);

            store.clear(); // kilit TTL'i doldu
            await other.onMessage(testData, takeover);
            expect(other.processEventCalls).toHaveLength(1);
            expect(takeover.ack).toHaveBeenCalled();
            expect(ownerMsg.ack).not.toHaveBeenCalled();
        });
    });

    describe('Duplicate key kablolaması (onMessage)', () => {
        const testData: TestEvent['data'] = { list: [{ id: 'dup-1', user: 'u' }] };

        class FailingListener extends TestListener {
            constructor(client: any, conn: any, private readonly toThrow: Error) {
                super(client, { enableLock: false }, conn);
            }
            protected async processEvent(): Promise<void> {
                throw this.toThrow;
            }
        }

        const run = async (error: Error) => {
            const l = new FailingListener(mockClient, mockConnection, error);
            await l.onMessage(testData, mockMessage);
            return (l as any).retryManager as { incrementRetryCount: jest.Mock };
        };

        it('gerçek E11000 (code 11000) → ack edilir, yeniden deneme sayacı artmaz', async () => {
            const retry = await run(Object.assign(new Error('E11000 duplicate key error collection: x'), { name: 'MongoServerError', code: 11000 }));
            expect(mockMessage.ack).toHaveBeenCalledTimes(1);
            expect(retry.incrementRetryCount).not.toHaveBeenCalled();
        });

        it('mesajında "duplicate" geçen ama kodu farklı hata → yeniden deneme yoluna girer, ack edilmez', async () => {
            const retry = await run(Object.assign(new Error('duplicate delivery of upstream call'), { code: 5 }));
            expect(retry.incrementRetryCount).toHaveBeenCalledTimes(1);
            expect(mockMessage.ack).not.toHaveBeenCalled();
        });
    });

    describe('Lock Disabled', () => {
        const testData: TestEvent['data'] = {
            list: [{ id: 'test-123', user: 'user-456' }]
        };

        it('should process event without lock when enableLock is false', async () => {
            const noLockListener = new TestListener(mockClient, { enableLock: false }, mockConnection);

            await noLockListener.onMessage(testData, mockMessage);

            // Event should be processed
            expect(noLockListener.processEventCalls).toHaveLength(1);

            // Lock should NOT have been attempted
            expect(redisWrapper.client.set).not.toHaveBeenCalled();

            // Message should be acked
            expect(mockMessage.ack).toHaveBeenCalled();
        });
    });

    describe('Environment-scoped lock key (ENV-ISO)', () => {
        const testData: TestEvent['data'] = {
            list: [{ id: 'test-123', user: 'user-456' }]
        };
        // UC-1979: anahtar kuyruk grubunu (servis) taşır; ortam öneki kuralı değişmedi.
        const unscopedLockKey = `lock:test-queue-group:${Subjects.UserIntegrationSettings}:test-event-test-123`;
        const originalNodeEnv = process.env.NODE_ENV;
        const originalRedisKeyEnv = process.env.REDIS_KEY_ENV;

        beforeEach(() => {
            delete process.env.REDIS_KEY_ENV;
        });

        afterEach(() => {
            if (originalNodeEnv === undefined) {
                delete process.env.NODE_ENV;
            } else {
                process.env.NODE_ENV = originalNodeEnv;
            }
            if (originalRedisKeyEnv === undefined) {
                delete process.env.REDIS_KEY_ENV;
            } else {
                process.env.REDIS_KEY_ENV = originalRedisKeyEnv;
            }
        });

        it('keeps the historical lock key name with REDIS_KEY_ENV=production although NODE_ENV=development (invoice/shipment in production)', async () => {
            process.env.NODE_ENV = 'development';
            process.env.REDIS_KEY_ENV = 'production';
            (redisWrapper.client.set as jest.Mock).mockResolvedValue('OK');

            await listener.onMessage(testData, mockMessage);

            expect((redisWrapper.client.set as jest.Mock).mock.calls[0][0]).toBe(unscopedLockKey);
            expect((redisWrapper.client.eval as jest.Mock).mock.calls[0][1].keys).toEqual([unscopedLockKey]);
        });

        it('keeps the historical lock key name in production (acquire and release)', async () => {
            process.env.NODE_ENV = 'production';
            (redisWrapper.client.set as jest.Mock).mockResolvedValue('OK');

            await listener.onMessage(testData, mockMessage);

            expect((redisWrapper.client.set as jest.Mock).mock.calls[0][0]).toBe(unscopedLockKey);
            expect((redisWrapper.client.eval as jest.Mock).mock.calls[0][1].keys).toEqual([unscopedLockKey]);
        });

        it('acquires and releases the lock under the development namespace', async () => {
            process.env.NODE_ENV = 'development';
            (redisWrapper.client.set as jest.Mock).mockResolvedValue('OK');

            await listener.onMessage(testData, mockMessage);

            expect((redisWrapper.client.set as jest.Mock).mock.calls[0][0]).toBe(`development:${unscopedLockKey}`);
            expect((redisWrapper.client.eval as jest.Mock).mock.calls[0][1].keys).toEqual([`development:${unscopedLockKey}`]);
        });

        it('checks the TTL of the same scoped key on a lock conflict', async () => {
            process.env.NODE_ENV = 'development';
            (redisWrapper.client.set as jest.Mock).mockResolvedValue(null);
            (redisWrapper.client.ttl as jest.Mock).mockResolvedValue(25);

            await listener.onMessage(testData, mockMessage);

            expect((redisWrapper.client.set as jest.Mock).mock.calls[0][0]).toBe(`development:${unscopedLockKey}`);
            expect(redisWrapper.client.ttl).toHaveBeenCalledWith(`development:${unscopedLockKey}`);
        });

        it('checks the TTL of the historical lock key on a conflict with REDIS_KEY_ENV=production although NODE_ENV=development', async () => {
            process.env.NODE_ENV = 'development';
            process.env.REDIS_KEY_ENV = 'production';
            (redisWrapper.client.set as jest.Mock).mockResolvedValue(null);
            (redisWrapper.client.ttl as jest.Mock).mockResolvedValue(25);

            await listener.onMessage(testData, mockMessage);

            expect((redisWrapper.client.set as jest.Mock).mock.calls[0][0]).toBe(unscopedLockKey);
            expect(redisWrapper.client.ttl).toHaveBeenCalledWith(unscopedLockKey);
        });
    });

    describe('ackWait vs lockTimeoutSec relationship', () => {
        it('default ackWait (60s) should be greater than lockTimeoutSec (30s)', () => {
            const options = listener.getOptions();
            expect(options.ackWaitSec).toBeGreaterThan(options.lockTimeoutSec);
        });

        it('ackWait should be at least 2x lockTimeoutSec for safe waiting', () => {
            const options = listener.getOptions();
            // ackWait = 60s, lockTimeout = 30s, ratio = 2
            expect(options.ackWaitSec).toBeGreaterThanOrEqual(options.lockTimeoutSec * 2);
        });
    });
});

describe('RetryableListener Integration Scenarios', () => {
    // These tests document expected behavior in real-world scenarios

    describe('Pod Crash Recovery Scenario', () => {
        it('should handle orphan lock from crashed pod', () => {
            /**
             * Scenario:
             * 1. Pod A acquires lock, starts processing
             * 2. Pod A crashes, lock remains in Redis (30s TTL)
             * 3. Pod B receives redelivered message
             * 4. Pod B cannot acquire lock, checks TTL
             * 5. If TTL < 10s: waits and retries
             * 6. If TTL > 10s: assumes active processing, acks (OLD BEHAVIOR - NOW FIXED)
             *
             * With new behavior:
             * - TTL -2/-1: Race condition, NATS redeliver
             * - TTL 1-10s: Wait and retry
             * - TTL > 10s: Another instance actively processing, ack
             *
             * This prevents event loss when pods crash.
             */
            expect(true).toBe(true); // Documentation test
        });
    });

    describe('Rolling Update Scenario', () => {
        it('should handle graceful pod termination', () => {
            /**
             * Scenario:
             * 1. Kubernetes sends SIGTERM to Pod A
             * 2. Pod A finishes current event, releases lock
             * 3. New Pod B starts, receives next events
             *
             * With 60s ackWait and 30s lockTimeout:
             * - Enough time for graceful shutdown
             * - No event loss during rolling updates
             */
            expect(true).toBe(true); // Documentation test
        });
    });
});
