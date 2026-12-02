// 🎯 Test-Friendly Export for moon-lib
// This file provides test-optimized versions of moon-lib exports
//
// 🚀 SIMPLIFIED USAGE (Updated June 2025):
// - After git pull: Only `npm i` required, no build needed
// - Build ONLY when this file (index.test.ts) changes
// - Use: `npm run build:test` to build after modifying this file
// - Agent script automatically detects if build is needed

import { Subjects, OptimisticLockingUtil as RealOptimisticLockingUtil, redisWrapper as realRedisWrapper } from './index';

// Global test cleanup registry
let testTimers: Set<any> = new Set();
let originalSetInterval: any;
let originalClearInterval: any;

// Override setInterval to track all timers
if (!originalSetInterval) {
  originalSetInterval = global.setInterval;
  originalClearInterval = global.clearInterval;
  
  global.setInterval = ((fn: any, delay: number, ...args: any[]) => {
    const timer = originalSetInterval(fn, delay, ...args);
    testTimers.add(timer);
    return timer;
  }) as any;
  
  global.clearInterval = ((timer: any) => {
    testTimers.delete(timer);
    return originalClearInterval(timer);
  }) as any;
}

// Mock the BatchProcessingEngine to prevent interval creation during tests
jest.mock('./services/batchProcessingEngine.service', () => {
  class MockMemoryManager {
    config = {};
    isMonitoring = false;
    monitoringInterval = null;

    constructor(config: any) {
      this.config = config;
    }

    startMonitoring() {
      this.isMonitoring = true;
      // Don't create real setInterval - completely mocked
    }

    stopMonitoring() {
      this.isMonitoring = false;
    }

    checkMemoryUsage() {
      return { used: 0, total: 0 };
    }
  }

  class MockBatchProcessingEngine {
    memoryManager: MockMemoryManager;
    performanceMonitor: any;
    
    constructor() {
      this.memoryManager = new MockMemoryManager({});
      this.performanceMonitor = {
        startMonitoring: jest.fn(),
        stopMonitoring: jest.fn(),
        collectMetrics: jest.fn(),
        getMetrics: jest.fn(() => ({})),
      };
    }

    start = jest.fn();
    stop = jest.fn();
    process = jest.fn();
    queue = [];
    isRunning = false;
  }

  return {
    BatchProcessingEngine: MockBatchProcessingEngine,
  };
});

// Mock PerformanceMonitor to prevent setInterval issues
jest.mock('./utils/performanceMonitor.util', () => {
  class MockPerformanceMonitor {
    config = {};
    metrics = {};
    isMonitoring = false;
    monitoringInterval = null;

    constructor(config: any) {
      this.config = config;
    }

    startMonitoring() {
      this.isMonitoring = true;
      // Don't create real setInterval - completely mocked
    }

    stopMonitoring() {
      this.isMonitoring = false;
    }

    collectMetrics() {
      return this.metrics;
    }

    getMetrics() {
      return this.metrics;
    }
  }

  return {
    PerformanceMonitor: MockPerformanceMonitor,
  };
});

// Mock problematic services first before importing
const mockEnhancedEntityDeletionRegistry = {
    getInstance: jest.fn(() => ({
        shutdown: jest.fn().mockResolvedValue(undefined),
        registerDeletionStrategy: jest.fn(),
        executeDeletion: jest.fn().mockResolvedValue({ success: true }),
        isStrategyRegistered: jest.fn().mockReturnValue(true),
        getAvailableStrategies: jest.fn().mockReturnValue([]),
        getMetrics: jest.fn().mockReturnValue({
            totalDeletions: 0,
            successfulDeletions: 0,
            failedDeletions: 0,
            averageExecutionTime: 0
        })
    }))
};

// Global cleanup function for all test timers
(global as any).cleanupAllTestTimers = () => {
  // Clear all tracked timers
  testTimers.forEach(timer => {
    originalClearInterval(timer);
  });
  testTimers.clear();
  
  // Clear any remaining timers by brute force
  const highestId = originalSetInterval(() => {}, 0) as any;
  // Symbol check: Node.js 20+ returns Symbol/object instead of number
  if (typeof highestId === 'number') {
    for (let i = 0; i < highestId; i++) {
      try {
        originalClearInterval(i);
      } catch (e) {
        // Ignore errors
      }
    }
  }
  originalClearInterval(highestId);
};

// Re-export everything from main index except problematic ones
export * from './index';

// 🧪 Test-specific overrides for problematic services
export const EnhancedEntityDeletionRegistry = mockEnhancedEntityDeletionRegistry;

// Test-specific service factories (override main exports)

// NATS Wrapper - Test-friendly version
export const createNatsWrapper = () => ({
    client: {
        publish: jest.fn((subject: string, data: any, callback?: () => void) => {
            if (callback) callback();
            return 'guid-' + Math.random().toString(36); // Stan publish returns string GUID
        }),
        subscribe: jest.fn(() => ({
            on: jest.fn(),
            unsubscribe: jest.fn(),
            setManualAckMode: jest.fn().mockReturnThis(),
            setAckWait: jest.fn().mockReturnThis(),
            setDurableName: jest.fn().mockReturnThis(),
            setDeliverAllAvailable: jest.fn().mockReturnThis(),
            setMaxInFlight: jest.fn().mockReturnThis(),
            setStartWithLastReceived: jest.fn().mockReturnThis(),
            setStartAtSequence: jest.fn().mockReturnThis(),
            setStartTime: jest.fn().mockReturnThis(),
            setStartAtTimeDelta: jest.fn().mockReturnThis(),
            close: jest.fn()
        })),
        subscriptionOptions: jest.fn(() => ({
            setManualAckMode: jest.fn().mockReturnThis(),
            setAckWait: jest.fn().mockReturnThis(),
            setDurableName: jest.fn().mockReturnThis(),
            setDeliverAllAvailable: jest.fn().mockReturnThis()
        })),
        // Stan interface EventEmitter methods
        close: jest.fn(),
        addListener: jest.fn(),
        on: jest.fn(),
        once: jest.fn(),
        prependListener: jest.fn(),
        prependOnceListener: jest.fn(),
        removeListener: jest.fn(),
        off: jest.fn(),
        removeAllListeners: jest.fn(),
        setMaxListeners: jest.fn(),
        getMaxListeners: jest.fn().mockReturnValue(10),
        listeners: jest.fn().mockReturnValue([]),
        rawListeners: jest.fn().mockReturnValue([]),
        emit: jest.fn().mockReturnValue(true),
        eventNames: jest.fn().mockReturnValue([]),
        listenerCount: jest.fn().mockReturnValue(0)
    },
    connect: jest.fn().mockResolvedValue(undefined)
});

// Tracer - Test-friendly version with complete Span interface
export const createTracer = (config: any) => ({
    startSpan: jest.fn(() => ({
        // Core Span methods
        setTag: jest.fn().mockReturnThis(),
        finish: jest.fn(),
        log: jest.fn().mockReturnThis(),
        setOperationName: jest.fn().mockReturnThis(),

        // Missing Span properties
        context: jest.fn().mockReturnValue({}),
        tracer: jest.fn().mockReturnValue({}),
        setBaggageItem: jest.fn().mockReturnThis(),
        getBaggageItem: jest.fn(),
        addTags: jest.fn().mockReturnThis(),
        setTags: jest.fn().mockReturnThis(),
        addReference: jest.fn().mockReturnThis(),
        followsFrom: jest.fn().mockReturnThis(),
        childOf: jest.fn().mockReturnThis(),
        logEvent: jest.fn().mockReturnThis(),
        logFields: jest.fn().mockReturnThis(),

        // Additional properties that might be needed
        uuid: jest.fn().mockReturnValue('mock-span-id'),
        operationName: jest.fn().mockReturnValue('mock-operation'),
        startTime: jest.fn().mockReturnValue(Date.now())
    })),
    inject: jest.fn(),
    extract: jest.fn(),
    close: jest.fn()
});

// Redis Wrapper - Test-friendly version
/**
 * Redis taklidinin paylasilan deposu.
 *
 * ⚠️ MODUL DUZEYINDE OLMAK ZORUNDA (issue #605 incelemesi): daha once
 * `setupTestEnvironment()` her `beforeEach`te `set`/`get`/`del`i YENI bir yerel
 * depoyla degistiriyordu, ama `scan`, `keys`, `sAdd`, `hGet` gibi geri kalan
 * komutlar ILK kurulumdaki closure'a bagli kaliyordu. Sonuc: testte yazilan bir
 * anahtar `get` ile gorunuyor, `scan` ile GORUNMUYORDU — sessiz ve teshisi zor
 * bir tutarsizlik. Artik reset depoyu DEGISTIRMIYOR, ICERIGINI temizliyor.
 */
const sharedMockStorage: Record<string, any> = {};

/** Test izolasyonu: referansi koru, icerigi bosalt. */
export const clearRedisMockStorage = (): void => {
    for (const key of Object.keys(sharedMockStorage)) {
        delete sharedMockStorage[key];
    }
};

export const createRedisWrapper = () => {
    const mockStorage = sharedMockStorage;
    return {
        client: {
            // ⚠️ GERCEK Redis semantigi: `NX`/`XX` guard'lari yazmayi
            // ENGELLEYEBILIR ve engellendiginde `SET` 'OK' degil `null` doner
            // (issue #641). Onceki taklit secenekleri TAMAMEN yok sayip her
            // cagride uzerine yaziyor ve 'OK' donuyordu; "yalnizca biri
            // kazanir" kurgulari (token rotasyon kilidi, dagitik kilit) testte
            // DOGRULANAMIYORDU — es zamanli iki cagri da kazandigini sanirdi.
            set: jest.fn((key: string, value: any, options?: any) => {
                if (options?.NX && key in mockStorage) return Promise.resolve(null);
                if (options?.XX && !(key in mockStorage)) return Promise.resolve(null);
                mockStorage[key] = value;
                return Promise.resolve('OK');
            }),
            get: jest.fn((key: string) => Promise.resolve(mockStorage[key] || null)),
            // ⚠️ GERCEK Redis semantigi: `DEL` SILINEN anahtar sayisini doner,
            // istenen anahtar sayisini DEGIL (issue #605 incelemesi). Onceki
            // taklit var olmayan bir anahtar icin de 1 donuyordu; "sildim mi?"
            // sorusunu `del`in donusuyle yanitlayan kod (tek seferlik token
            // tuketimi, es zamanlilik korumasi) testte DOGRULANAMIYORDU.
            del: jest.fn((key: string | string[]) => {
                const keys = Array.isArray(key) ? key : [key];
                let removed = 0;
                for (const k of keys) {
                    if (k in mockStorage) {
                        delete mockStorage[k];
                        removed++;
                    }
                }
                return Promise.resolve(removed);
            }),
            incr: jest.fn((key: string) => {
                const current = parseInt(mockStorage[key] || '0');
                mockStorage[key] = (current + 1).toString();
                return Promise.resolve(current + 1);
            }),
            expire: jest.fn((key: string, seconds: number) => Promise.resolve(1)),
            // Set operations — issue #555 stockUpdateBatcher.job kuyruğu için
            sAdd: jest.fn((key: string, member: string | string[]) => {
                if (!mockStorage[key]) mockStorage[key] = new Set<string>();
                if (!(mockStorage[key] instanceof Set)) mockStorage[key] = new Set<string>();
                const members = Array.isArray(member) ? member : [member];
                let added = 0;
                for (const m of members) {
                    if (!mockStorage[key].has(m)) {
                        mockStorage[key].add(m);
                        added++;
                    }
                }
                return Promise.resolve(added);
            }),
            sMembers: jest.fn((key: string) => {
                if (mockStorage[key] instanceof Set) {
                    return Promise.resolve(Array.from(mockStorage[key] as Set<string>));
                }
                return Promise.resolve([] as string[]);
            }),
            sRem: jest.fn((key: string, member: string | string[]) => {
                if (!(mockStorage[key] instanceof Set)) return Promise.resolve(0);
                const members = Array.isArray(member) ? member : [member];
                let removed = 0;
                for (const m of members) {
                    if (mockStorage[key].delete(m)) removed++;
                }
                return Promise.resolve(removed);
            }),
            sCard: jest.fn((key: string) => {
                if (mockStorage[key] instanceof Set) return Promise.resolve(mockStorage[key].size);
                return Promise.resolve(0);
            }),
            scan: jest.fn((cursor: number, options?: any) => {
                // Mock return format expected by signoutAll.ts: { cursor, keys }
                const mockKeys = Object.keys(mockStorage).filter(key => {
                    if (options && options.MATCH) {
                        // Simple pattern matching for MATCH option
                        const pattern = options.MATCH.replace(/\*/g, '.*');
                        const regex = new RegExp(pattern);
                        return regex.test(key);
                    }
                    return true;
                });
                return Promise.resolve({ cursor: 0, keys: mockKeys });
            }),
            lPush: jest.fn((key: string, value: string) => {
                if (!mockStorage[key]) mockStorage[key] = [];
                if (!Array.isArray(mockStorage[key])) mockStorage[key] = [];
                mockStorage[key].unshift(value);
                return Promise.resolve(mockStorage[key].length);
            }),
            lLen: jest.fn((key: string) => {
                if (Array.isArray(mockStorage[key])) {
                    return Promise.resolve(mockStorage[key].length);
                }
                return Promise.resolve(0);
            }),
            // Hash operations - SessionTracker için gerekli
            hSet: jest.fn((key: string, fieldOrObject: string | Record<string, any>, value?: any) => {
                if (!mockStorage[key]) mockStorage[key] = {};
                if (typeof mockStorage[key] !== 'object') mockStorage[key] = {};

                // Support both signatures: hSet(key, field, value) and hSet(key, object)
                if (typeof fieldOrObject === 'object') {
                    Object.assign(mockStorage[key], fieldOrObject);
                    return Promise.resolve(Object.keys(fieldOrObject).length);
                } else {
                    mockStorage[key][fieldOrObject] = value;
                    return Promise.resolve(1);
                }
            }),
            hGet: jest.fn((key: string, field: string) => {
                if (!mockStorage[key] || typeof mockStorage[key] !== 'object') return Promise.resolve(null);
                return Promise.resolve(mockStorage[key][field] || null);
            }),
            hGetAll: jest.fn((key: string) => {
                if (!mockStorage[key] || typeof mockStorage[key] !== 'object') return Promise.resolve({});
                return Promise.resolve(mockStorage[key]);
            }),
            hDel: jest.fn((key: string, field: string) => {
                if (mockStorage[key] && typeof mockStorage[key] === 'object') {
                    delete mockStorage[key][field];
                    return Promise.resolve(1);
                }
                return Promise.resolve(0);
            }),
            // List operations - LoginAttempts için gerekli
            lTrim: jest.fn((key: string, start: number, stop: number) => {
                if (Array.isArray(mockStorage[key])) {
                    mockStorage[key] = mockStorage[key].slice(start, stop + 1);
                }
                return Promise.resolve('OK');
            }),
            lRange: jest.fn((key: string, start: number, stop: number) => {
                if (!Array.isArray(mockStorage[key])) return Promise.resolve([]);
                const end = stop === -1 ? mockStorage[key].length : stop + 1;
                return Promise.resolve(mockStorage[key].slice(start, end));
            }),
            // Additional operations for permission caching
            keys: jest.fn((pattern: string) => {
                const regexPattern = pattern.replace(/\*/g, '.*').replace(/\?/g, '.');
                const regex = new RegExp(`^${regexPattern}$`);
                const matchingKeys = Object.keys(mockStorage).filter(key => regex.test(key));
                return Promise.resolve(matchingKeys);
            }),
            exists: jest.fn((key: string) => {
                return Promise.resolve(mockStorage[key] !== undefined ? 1 : 0);
            }),
            ttl: jest.fn((key: string) => {
                // Mock TTL - always return a value indicating key has TTL
                // In real implementation, this would track expiration times
                return Promise.resolve(mockStorage[key] !== undefined ? 300 : -2);
            }),
            // Lua script execution - orderJob lock/unlock için gerekli
            eval: jest.fn((script: string, options?: { keys?: string[], arguments?: any[] }) => {
                // Simple mock - returns 1 (success) for lock operations
                return Promise.resolve(1);
            }),
            quit: jest.fn().mockResolvedValue(undefined),
            on: jest.fn((event: string, handler: Function) => { }) // Add event listener mock
        },
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        getOrder: jest.fn().mockResolvedValue(null),
        setOrder: jest.fn().mockResolvedValue('OK'),
        delOrder: jest.fn().mockResolvedValue(1),
        // NOT (issue #639): gercek RedisWrapper'da `deleteOrder` var
        // (redisWrapper.service.ts:121) ama mock'ta yoktu; orders'ta silme route'unu
        // olcen testler "redisWrapper.deleteOrder is not a function" ile kiriliyordu.
        // Mock yuzeyi gercek servisle ayni olmali.
        deleteOrder: jest.fn().mockResolvedValue(1),
    };
};

// Export redisWrapper instance for direct usage
export const redisWrapper = createRedisWrapper();

// UC-923: BaseUserSessionsRevokedListener gerçek RetryableListener'dan türer (MockRetryableListener
// ona dokunmaz); gerçek kurucu RetryManager üzerinden gerçek tekilin istemcisini ister. Mock istemci
// bağlanır — servis testleri processEvent'i doğrudan çağırır, sayaç Redis'e yazmaz.
(realRedisWrapper as any)._client = redisWrapper.client;

// Security Services - Test-friendly version
export const createMicroserviceSecurityService = (config: any = {}) => {
    const defaultConfig = {
        serviceName: 'test-service',
        requestWindowMs: 15 * 60 * 1000,
        maxRequestsPerWindow: 100,
        maxLoginAttempts: 5,
        lockoutTimeMinutes: 15,
        apiPathRegex: /\/api\/.*/,
        enableXSSProtection: true,
        enableSQLInjectionProtection: true,
        enableFileUploadValidation: true,
        maxFileSize: 5 * 1024 * 1024, // 5MB
        allowedFileTypes: ['jpg', 'jpeg', 'png', 'pdf'],
        enableCSP: true,
        enableHSTS: true,
        enableXFrameOptions: true,
        enableXContentTypeOptions: true,
        jwtKey: 'test-jwt-key-for-tests-only'
    };
    
    const mockConfig = { ...defaultConfig, ...config };
    
    // Mock validation result
    const mockValidationResult = { isValid: true, errors: [] };
    
    // Create mock for basic middleware structure
    const createMockMiddleware = () => jest.fn().mockImplementation((req: any, res: any, next: any) => {
        // Cookie ayarlama fonksiyonalitesini ekle
        const originalSend = res.send;
        res.send = function(body: any) {
            // Eğer session ve JWT varsa cookie'yi ayarla
            if (req.session && req.session.jwt) {
                if (!res.getHeader('Set-Cookie')) {
                    res.setHeader('Set-Cookie', [`session=${req.session.jwt}; path=/; httpOnly`]);
                }
            }
            return originalSend.call(this, body);
        };
        next();
    });
    
    // JWT oluşturma ve cookie yardımcı fonksiyonu
    const createSessionJWT = (user: any) => {
        try {
            // Test ortamında doğru bir JWT oluştur
            const jwt = require('jsonwebtoken');
            const payload = {
                id: user.id || '123-test-id',
                email: user.email || 'test@example.com',
                name: user.name || 'Test User',
                sessionId: user.sessionId || `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
            };
            
            // JWT KEY'i test ortamından veya tanımlı değerden al
            const jwtKey = process.env.JWT_KEY || mockConfig.jwtKey;
            return jwt.sign(payload, jwtKey);
        } catch (error) {
            console.error('JWT Token oluşturma hatası:', error);
            return 'mock-jwt-test-token';
        }
    };
    
    // Cookie ayarlama işlemi için yardımcı fonksiyon
    const setSessionCookie = (req: any, res: any, jwt: string) => {
        if (req && req.session) {
            req.session.jwt = jwt;
        }
        
        // Cookie header'larını ekle
        res.cookie = res.cookie || function(name: string, value: string, options?: any) {
            const cookieHeader = `${name}=${value}; path=${options?.path || '/'}${options?.httpOnly ? '; httpOnly' : ''}`;
            if (!res.getHeader('Set-Cookie')) {
                res.setHeader('Set-Cookie', [cookieHeader]);
            } else {
                const existingCookies = res.getHeader('Set-Cookie');
                if (Array.isArray(existingCookies)) {
                    res.setHeader('Set-Cookie', [...existingCookies, cookieHeader]);
                } else {
                    res.setHeader('Set-Cookie', [existingCookies as string, cookieHeader]);
                }
            }
            return res;
        };
        
        return res.cookie('session', jwt, { httpOnly: true, path: '/' });
    };
    
    return {
        config: mockConfig,
        createSessionJWT,
        setSessionCookie,
        
        // Validator mock
        validator: {
            validateInput: jest.fn().mockResolvedValue(mockValidationResult),
            validateFileUpload: jest.fn().mockResolvedValue({
                isValid: true,
                errors: []
            }),
            sanitizeInput: jest.fn(input => input),
            detectSQLInjection: jest.fn().mockReturnValue(false),
            detectNoSQLInjection: jest.fn().mockReturnValue(false)
        },
        
        // Rate limiter mock
        rateLimiter: {
            middleware: createMockMiddleware(),
            reset: jest.fn().mockResolvedValue(undefined)
        },
        
        // Brute force protection mock
        bruteForceProtection: {
            loginProtection: createMockMiddleware(),
            handleFailedLogin: jest.fn().mockReturnValue(createMockMiddleware()),
            recordFailedAttempt: jest.fn().mockResolvedValue(undefined),
            getStatus: jest.fn().mockResolvedValue({
                allowed: true,
                remainingTime: 0
            }),
            isBlocked: jest.fn().mockResolvedValue(false),
            getAttemptCount: jest.fn().mockResolvedValue(0)
        },
        
        // Security headers mock
        securityHeaders: {
            middleware: createMockMiddleware()
        },
        
        // Security manager mock
        securityManager: {},
        
        // Core middleware methods
        getRateLimitMiddleware: createMockMiddleware,
        getBruteForceMiddleware: createMockMiddleware,
        getSecurityHeadersMiddleware: createMockMiddleware,
        getFailedLoginHandlerMiddleware: createMockMiddleware,
        getUserRateLimitMiddleware: createMockMiddleware,
        getFileUploadValidationMiddleware: createMockMiddleware,
        // CSRF koruması ve NoSQL sanitization
        getNoSQLSanitizerMiddleware: createMockMiddleware,
        getJwtCsrfProtectionMiddleware: createMockMiddleware,
        generateCsrfToken: jest.fn().mockReturnValue('mock-csrf-token-for-testing'),
        
        // Core validation methods
        validateInput: jest.fn().mockResolvedValue(mockValidationResult),
        validateFileUpload: jest.fn().mockResolvedValue({
            isValid: true,
            errors: []
        }),
        
        // Status and tracking methods
        getStatus: jest.fn().mockResolvedValue({
            allowed: true,
            remainingTime: 0
        }),
        recordFailedAttempt: jest.fn().mockResolvedValue(undefined),
        isBlocked: jest.fn().mockResolvedValue(false),
        getAttemptCount: jest.fn().mockResolvedValue(0)
    };
};

// Export mock security service instances for direct usage in tests
export const microserviceSecurityService = createMicroserviceSecurityService();

// ============================================================================
// UserContext Utility Mocks - SubUser Mode Testing
// ============================================================================

/**
 * SubUser mode test payload oluşturur
 * @param parentUserId Parent User ID (veri erişimi için)
 * @param subUserId SubUser'ın gerçek ID'si (loglama için)
 */
export const createSubUserPayload = (parentUserId: string, subUserId: string) => ({
    id: parentUserId,           // Parent User ID (veri erişimi için)
    email: "parent@test.com",
    name: "Parent",
    surname: "User",
    role: 1,                    // UserRole.User
    isSubUserMode: true,        // SubUser modunda
    subUserId: subUserId,       // SubUser'ın gerçek ID'si
    subUserEmail: "subuser@test.com",
    subUserRole: 2              // UserRole.SubUser
});

/**
 * Normal user payload oluşturur
 * @param userId User ID
 */
export const createNormalUserPayload = (userId: string) => ({
    id: userId,
    email: "user@test.com",
    name: "Normal",
    surname: "User",
    role: 1,                    // UserRole.User
    isSubUserMode: false
});

/**
 * İşlemi yapan kullanıcının ID'sini döndürür
 * SubUser modunda subUserId, normal modda id döner
 *
 * Loglama alanları için kullanılmalı:
 * - StockHistory.user, PriceHistory.user
 * - WorkPackageHistory.performedBy, OrderHistory.performedBy
 * - assignee alanları
 */
export const getPerformerId = jest.fn().mockImplementation((user: any) => {
    if (user.isSubUserMode && user.subUserId) {
        return user.subUserId;  // SubUser'ın gerçek ID'si
    }
    return user.id;  // Normal kullanıcı ID'si (Parent User)
});

/**
 * Veri erişimi için kullanıcı ID'sini döndürür
 * Her zaman parent user ID döner (SubUser modunda bile)
 *
 * Veri sahipliği alanları için kullanılmalı:
 * - Entity.user alanı (filtreleme için)
 * - Sahiplik kontrolü
 */
export const getDataOwnerId = jest.fn().mockImplementation((user: any) => {
    return user.id;  // Bu zaten parent ID (SubUser modunda)
});

/**
 * SubUser modu kontrolü
 */
export const isSubUserMode = jest.fn().mockImplementation((user: any) => {
    return user.isSubUserMode === true && !!user.subUserId;
});

/**
 * SubUser'ın parent User ID'sini döndürür
 * Güvenlik kontrollerinde kullanılır
 */
export const getParentUserId = jest.fn().mockImplementation((user: any) => {
    // SubUser modunda req.currentUser.id zaten parent ID
    return user.id;
});

/**
 * UserContext mock'larını resetler
 */
export const resetUserContextMocks = () => {
    getPerformerId.mockClear();
    getDataOwnerId.mockClear();
    isSubUserMode.mockClear();
    getParentUserId.mockClear();
};

export const tracer = {
    startSpan: jest.fn().mockReturnValue({
        setTag: jest.fn().mockReturnThis(),
        finish: jest.fn().mockReturnThis(),
        log: jest.fn().mockReturnThis()
    }),
    inject: jest.fn(),
    getMockSpan: jest.fn().mockReturnValue({
        setTag: jest.fn().mockReturnThis(),
        finish: jest.fn().mockReturnThis(),
        log: jest.fn().mockReturnThis()
    }),
    clearMock: jest.fn(), // Added clearMock to the tracer mock
};

// NATS Wrapper - Centralized mock instance
export const natsWrapper = {
    client: {
        publish: jest.fn().mockImplementation((subject: string, data: string, callback: () => void) => {
            callback();
        }),
        // Stan interface için gerekli diğer metotlar
        close: jest.fn(),
        subscribe: jest.fn().mockReturnValue({
            on: jest.fn(),
            setDeliverAllAvailable: jest.fn().mockReturnThis(),
            setDurableName: jest.fn().mockReturnThis(),
            setManualAckMode: jest.fn().mockReturnThis(),
            setAckWait: jest.fn().mockReturnThis(),
            setMaxInFlight: jest.fn().mockReturnThis(),
            setDeliverToAll: jest.fn().mockReturnThis(),
            setStartAtSequence: jest.fn().mockReturnThis(),
            setStartAtTimeDelta: jest.fn().mockReturnThis(),
            setStartAtTime: jest.fn().mockReturnThis(),
            setStartWithLastReceived: jest.fn().mockReturnThis(),
            close: jest.fn(),
        }),
        subscriptionOptions: jest.fn().mockReturnValue({
            setDeliverAllAvailable: jest.fn().mockReturnThis(),
            setDurableName: jest.fn().mockReturnThis(),
            setManualAckMode: jest.fn().mockReturnThis(),
            setAckWait: jest.fn().mockReturnThis(),
            setMaxInFlight: jest.fn().mockReturnThis(),
            setDeliverToAll: jest.fn().mockReturnThis(),
            setStartAtSequence: jest.fn().mockReturnThis(),
            setStartAtTimeDelta: jest.fn().mockReturnThis(),
            setStartAtTime: jest.fn().mockReturnThis(),
            setStartWithLastReceived: jest.fn().mockReturnThis(),
        }),
        on: jest.fn(),
        off: jest.fn(),
        once: jest.fn(),
        prependListener: jest.fn(),
        prependOnceListener: jest.fn(),
        removeListener: jest.fn(),
        removeAllListeners: jest.fn(),
        setMaxListeners: jest.fn(),
        getMaxListeners: jest.fn(),
        listeners: jest.fn(),
        rawListeners: jest.fn(),
        emit: jest.fn(),
        eventNames: jest.fn(),
        listenerCount: jest.fn(),
        addListener: jest.fn(),
    },
    connect: jest.fn().mockResolvedValue(undefined),
    isConnected: jest.fn().mockReturnValue(true),
    onConnectionLost: jest.fn(),
    close: jest.fn(),
};

// Logger - Centralized mock
export const logger = {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    verbose: jest.fn()
};

// saveWithRetry sahtesi: gerçek sözleşmeyle AYNI tekrar kuralı (TASK-MUEM4VTE4HLFW).
// reapply yoksa tek deneme; reapply varsa sürüm hatasında belge _id ile yeniden okunur,
// reapply taze belgeye uygulanır ve taze belge kaydedilir (bekleme yok). Session
// parametresi yoksa belgenin bağlı session'ı (doc.$session()) kullanılır; yeniden okuma
// ve taze belgenin kaydı o session ile yapılır (transaction içinde de). İlk deneme eski
// sahte gibi argümansız save(). Yalnız backoff ve loglama atlanır.
const mockSaveWithRetry = async (doc: any, _operationName?: string, session?: any, reapply?: (fresh: any) => any) => {
    // Eğer save metodu yoksa mock bir sonuç döndür
    if (!doc || typeof doc.save !== 'function') {
        return { ...doc, _id: doc.id || 'mock-id' };
    }
    const canReload = typeof reapply === 'function';
    const boundSession = session ?? (typeof doc.$session === 'function' ? doc.$session() : undefined) ?? undefined;
    let target = doc;
    for (let attempt = 1; ; attempt++) {
        try {
            return await (attempt === 1 ? target.save() : target.save(boundSession ? { session: boundSession } : {}));
        } catch (error: any) {
            const isVersionError = error instanceof Error && (
                error.message.includes('version') ||
                error.message.includes('VersionError') ||
                error.message.includes('No matching document found')
            );
            if (!canReload || !isVersionError || attempt >= 5) {
                throw error;
            }
            const query = doc.constructor.findById(doc._id);
            const fresh = await (boundSession && typeof query?.session === 'function' ? query.session(boundSession) : query);
            if (!fresh) {
                throw new Error(`Document not found: ${doc._id}`);
            }
            await reapply!(fresh);
            target = fresh;
        }
    }
};

// Açık EVU yardımcısı sahtede de GERÇEK: Outbox'a `Model.db.model('Outbox')` ile yazar, hata
// fırlatmaz. Servis testleri EVU'yu gerçek Outbox satırı olarak sayabilir; bağlantıda Outbox
// modeli yoksa yardımcı hatayı loglayıp false döner (TASK-MUHKJ49C3M25J).
const realPublishVersionEvent = (Model: any, doc: any, options?: any) =>
    RealOptimisticLockingUtil.publishVersionEvent(Model, doc, options);

// OptimisticLockingUtil - Centralized mock
export const OptimisticLockingUtil = {
    saveWithRetry: jest.fn().mockImplementation(mockSaveWithRetry),
    publishVersionEvent: jest.fn().mockImplementation(realPublishVersionEvent),
    updateWithRetry: jest.fn().mockImplementation(
        async (model, id, updateData, options = {}) => {
            const result = await model.findByIdAndUpdate(
                id,
                updateData,
                { new: true, omitUndefined: true, ...options }
            );

            if (!result) {
                throw new Error(`Document not found: ${id}`);
            }

            return result;
        }
    ),
    updateMetadataWithRetry: jest.fn().mockImplementation(
        async (model, id, updateData, options = {}) => {
            const result = await model.findByIdAndUpdate(
                id,
                updateData,
                { new: true, omitUndefined: true, ...options }
            );

            if (!result) {
                throw new Error(`Document not found: ${id}`);
            }

            return result;
        }
    ),
    applyVersionedUpdate: jest.fn().mockImplementation(
        async (Model: any, id: string, version: number, updateFields: Record<string, any>, _operationName?: string,
            options: { returnPreImage?: boolean } = {}) => {
            // GERÇEK implementasyonla AYNI atomik sorgu + AYNI iki-tur TOCTOU
            // koruması — yarış testleri ancak böyle anlamlı kalır (basit bir
            // sahte, sınanan yarışın kendisini yok eder). Yalnız versiyon-event
            // yayını atlanır: test ortamında outbox yok.
            // UC-2444: `returnPreImage` gerçek imzayla aynı (before = CAS'ın ezdiği belge)
            const withPreImage = options.returnPreImage === true;
            const result = (outcome: string, doc: any, before: any) => (withPreImage ? { outcome, doc, before } : { outcome, doc });
            for (let attempt = 0; attempt < 2; attempt++) {
                const written = await Model.findOneAndUpdate(
                    { _id: id, version: { $lt: version } },
                    { $set: { ...updateFields, version, updatedOn: new Date() } },
                    { new: !withPreImage }
                );
                if (written) {
                    if (!withPreImage) return { outcome: 'applied', doc: written };
                    const fresh = await Model.findOne({ _id: id, includeDeleted: true });
                    return result('applied', fresh ?? written, written);
                }
                // Zincir-güvenli exists: model MOCK'LANMIŞ testlerde findOne
                // sorgu nesnesi değil düz değer/promise dönebilir — select/lean
                // varsa kullanılır, yoksa sonuç doğrudan değerlendirilir.
                const query: any = Model.findOne({ _id: id, includeDeleted: true });
                const exists = (query && typeof query.select === 'function')
                    ? await query.select('_id').lean()
                    : await query;
                if (!exists) return result('missing', null, null);
                // exists ama eşleşmedi: arada doğmuş düşük versiyon olabilir —
                // ikinci turda kesinleşir (versiyonlar yalnız yukarı gider)
            }
            return result('stale', null, null);
        }
    ),
    retryWithOptimisticLocking: jest.fn().mockImplementation(async (operation, maxRetries = 3, backoffMs = 100, operationName = 'operation') => {
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                const result = await operation();
                if (attempt > 1) {
                    logger.info(`${operationName} başarılı (attempt ${attempt}/${maxRetries})`);
                }
                return result;
            } catch (error: any) {
                const isVersionError = error instanceof Error && (
                    error.message.includes('version') ||
                    error.message.includes('VersionError') ||
                    error.message.includes('No matching document found')
                );

                if (isVersionError && attempt < maxRetries) {
                    const delayMs = backoffMs * Math.pow(2, attempt - 1);
                    logger.warn(`${operationName} version conflict (attempt ${attempt}/${maxRetries}), retrying in ${delayMs}ms...`);
                    await new Promise(resolve => setTimeout(resolve, delayMs));
                    continue;
                }

                logger.error(`${operationName} failed after ${attempt} attempts:`, error);
                throw error;
            }
        }

        throw new Error(`${operationName}: Maximum retry attempts (${maxRetries}) reached`);
    }),
    getSessionFromRequest: jest.fn().mockImplementation((req) => {
        return req?.dbSession || undefined;
    }),
    isInTransaction: jest.fn().mockImplementation((req) => {
        return req?.dbSession?.inTransaction?.() || false;
    }),
    getStats: jest.fn().mockImplementation((req) => {
        const hasSession = !!req?.dbSession;
        const inTransaction = hasSession && req.dbSession.inTransaction?.();
        const sessionId = hasSession ? req.dbSession.id : undefined;

        return {
            hasSession,
            inTransaction,
            sessionId,
            features: {
                sessionAware: true,
                contextAware: true
            }
        };
    }),
    // Context-aware methods (new in Issue #252 fix)
    saveWithContext: jest.fn().mockImplementation(async (doc, req, operationName) => {
        // Extract session from request if available
        const session = req?.dbSession;

        // Mock save metodu - session varsa kullan
        if (doc && typeof doc.save === 'function') {
            return await doc.save(session ? { session } : {});
        }
        // Eğer save metodu yoksa mock bir sonuç döndür
        return { ...doc, _id: doc.id || 'mock-id' };
    }),
    updateWithContext: jest.fn().mockImplementation(
        async (model, id, updateData, req, operationName, options = {}) => {
            // Extract session from request if available
            const session = req?.dbSession;

            const result = await model.findByIdAndUpdate(
                id,
                updateData,
                { new: true, omitUndefined: true, ...(session ? { session } : {}), ...options }
            );

            if (!result) {
                throw new Error(`Document not found: ${id}`);
            }

            return result;
        }
    ),
    bulkWithRetry: jest.fn().mockImplementation(
        async (model: any, operations: any[], session?: any, operationName?: string) => {
            // Mock bulk operations
            return {
                insertedCount: operations.filter((op: any) => op.insertOne).length,
                modifiedCount: operations.filter((op: any) => op.updateOne || op.updateMany).length,
                deletedCount: operations.filter((op: any) => op.deleteOne || op.deleteMany).length,
                matchedCount: operations.length
            };
        }
    ),
    bulkWithContext: jest.fn().mockImplementation(
        async (model, operations, req, operationName, options = {}) => {
            // Extract session from request if available
            const session = req?.dbSession;

            // Mock bulk operations
            return {
                insertedCount: operations.filter((op: any) => op.insertOne).length,
                modifiedCount: operations.filter((op: any) => op.updateOne || op.updateMany).length,
                deletedCount: operations.filter((op: any) => op.deleteOne || op.deleteMany).length,
                matchedCount: operations.length
            };
        }
    )
};

export const EventPublisher = {
    start: jest.fn().mockResolvedValue(undefined),
    stop: jest.fn(),
    processEvents: jest.fn().mockResolvedValue(undefined),
    monitorFailedEvents: jest.fn().mockResolvedValue(undefined),
    publishEvent: jest.fn().mockResolvedValue(undefined)
}

export const EventPublisherJob = jest.fn().mockReturnValue(EventPublisher);

export const RetryableListener = class MockRetryableListener {
    constructor (client: any, options: any = {}) {
        this.retryOptions = {
            maxRetries: options?.maxRetries || 3,
            deadLetterMaxRetries: options?.deadLetterMaxRetries || 5,
            enableDeadLetter: options?.enableDeadLetter !== false
        };
    }

    retryOptions: any;
    subject = Subjects.EntityDeleted;
    queueGroupName = 'test-service';

    // Gerçek sınıftaki kilit değeri soneki (heartbeat yapan alt sınıflar beklenen değeri bununla kurar)
    static lockValueSuffix(payloadFingerprint?: string, deliverySequence?: number): string {
        if (!payloadFingerprint) return '';
        return deliverySequence !== undefined ? `@${deliverySequence}#${payloadFingerprint}` : `#${payloadFingerprint}`;
    }

    // RetryableListener'ın retry mantığını simüle et
    async onMessage(data: any, msg: any) {
        const eventId = this.getEventId(data);
        const retryKey = `retry:${this.subject}:${eventId}`;

        try {
            // RetryCount kontrol et - await kullanarak
            const retryCountStr = await redisWrapper.client.get(retryKey);
            const retryCount = retryCountStr ? parseInt(retryCountStr, 10) : 0;

            logger.info(`[Mock] Processing event ${this.subject}:${eventId}, retry count: ${retryCount}`);

            if (retryCount >= this.retryOptions.maxRetries) {
                // Max retry aşıldı, ack gönder ve dead letter'a ekle
                msg.ack();
                if (this.retryOptions.enableDeadLetter) {
                    logger.info(`[Mock] Moving to dead letter queue: ${this.subject}:${eventId}`);
                }
                return;
            }

            // İşlemi çalıştır
            await this.processEvent(data);

            logger.info(`[Mock] Event processed successfully: ${this.subject}:${eventId}`);
            // Başarılı, retry sayacını sıfırla
            await redisWrapper.client.del(retryKey);
            msg.ack();
        } catch (error) {
            // Hata durumunda retry sayacını artır
            const retryCountStr = await redisWrapper.client.get(retryKey);
            const retryCount = retryCountStr ? parseInt(retryCountStr, 10) : 0;
            const newCount = retryCount + 1;

            logger.info(`[Mock] Retry attempt ${newCount} for ${this.subject}:${eventId}`);

            logger.info(`[Debug] Redis set çağrısı yapılıyor, key: ${retryKey}, value: ${newCount}`);
            await redisWrapper.client.set(retryKey, newCount.toString());
            logger.info('[Debug] Redis set çağrısı tamamlandı');

            // Max retry aşıldıysa ack ve dead letter
            if (newCount >= this.retryOptions.maxRetries) {
                msg.ack();
                if (this.retryOptions.enableDeadLetter) {
                    logger.info(`[Mock] Moving to dead letter queue after max retries: ${this.subject}:${eventId}`);
                }
            }
            // Değilse hatayı fırlat, test içinde yakalanacak
            else {
                throw error;
            }
        }
    }

    // Alt sınıflar tarafından override edilecek
    async processEvent(data: any) {
        // Boş implementasyon
    }

    // Alt sınıflar tarafından override edilecek
    getEventId(data: any): string {
        return 'mock-id';
    }
}

// AuthFailureTracker - Centralized mock (issue #521, operation-aware #566)
export const AuthFailureTracker = {
    initialize: jest.fn(),
    getKey: jest.fn((userId: string, integrationId: string, operationType?: string) =>
        `integration:auth-failures:${userId}:${integrationId}:${operationType || 'OTHER'}`),
    getFailedOpsKey: jest.fn((userId: string, integrationId: string) =>
        `integration:auth-failed-ops:${userId}:${integrationId}`),
    increment: jest.fn().mockResolvedValue(1),
    reset: jest.fn().mockResolvedValue(undefined),
    // UC-1310: UserIntegrationSettings dinleyicileri cagirir; servis testleri listeye gore dogrular
    resetOnReactivation: jest.fn().mockResolvedValue(0),
    get: jest.fn().mockResolvedValue(0),
};

// Model Creation Functions - Test-friendly versions
// NOT (issue #639): Statik metot kumesi asagidaki createOutboxMock ile AYNI olmali.
// `deleteMany` burada eksikti; `jest.requireActual('../models/outbox.schema')` ile
// gercek semayi isteyen testler yine bu mock'a dusuyor ve temizlik adiminda
// "Outbox.deleteMany is not a function" ile kiriliyordu.
export const createOutboxModel = jest.fn(() => ({
    build: jest.fn().mockReturnValue({
        save: jest.fn().mockResolvedValue({
            _id: 'mock-outbox-id',
            __v: 0
        })
    }),
    create: jest.fn().mockResolvedValue({
        _id: 'mock-outbox-id',
        __v: 0
    }),
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findByIdAndDelete: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    deleteOne: jest.fn(),
    deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    updateOne: jest.fn(),
    updateMany: jest.fn().mockResolvedValue({ nModified: 0 }),
    countDocuments: jest.fn().mockResolvedValue(0),
    aggregate: jest.fn().mockResolvedValue([])
}));

// Outbox Mock - Universal mock for all services
export const createOutboxMock = () => {
    const mockOutboxConstructor = jest.fn().mockImplementation(() => ({
        save: jest.fn().mockResolvedValue({
            _id: 'mock-outbox-id',
            __v: 0
        })
    }));

    // Static methods - All Mongoose model methods
    (mockOutboxConstructor as any).deleteMany = jest.fn().mockResolvedValue({ deletedCount: 0 });
    (mockOutboxConstructor as any).findOne = jest.fn().mockResolvedValue(null);
    (mockOutboxConstructor as any).find = jest.fn().mockResolvedValue([]);
    (mockOutboxConstructor as any).create = jest.fn().mockResolvedValue({
        _id: 'mock-outbox-id',
        __v: 0
    });
    (mockOutboxConstructor as any).updateOne = jest.fn().mockResolvedValue({ nModified: 1 });
    (mockOutboxConstructor as any).updateMany = jest.fn().mockResolvedValue({ nModified: 0 });
    (mockOutboxConstructor as any).findById = jest.fn().mockResolvedValue(null);
    (mockOutboxConstructor as any).findByIdAndUpdate = jest.fn().mockResolvedValue(null);
    (mockOutboxConstructor as any).findByIdAndDelete = jest.fn().mockResolvedValue(null);
    (mockOutboxConstructor as any).countDocuments = jest.fn().mockResolvedValue(0);
    (mockOutboxConstructor as any).aggregate = jest.fn().mockResolvedValue([]);

    // Add build() method for services that use it (like Catalog Excel Service)
    (mockOutboxConstructor as any).build = jest.fn().mockImplementation((attrs: any) => ({
        ...attrs,
        save: jest.fn().mockResolvedValue({
            _id: attrs._id || 'mock-outbox-id',
            ...attrs,
            __v: 0
        })
    }));

    return {
        Outbox: mockOutboxConstructor
    };
};

// Global Test Setup Helper - All services can use this
export const setupTestEnvironment = () => {
    // Clear all mocks before each test
    jest.clearAllMocks();

    // Reset UserContext mocks
    getPerformerId.mockClear();
    getDataOwnerId.mockClear();
    isSubUserMode.mockClear();
    getParentUserId.mockClear();
    
    // Reset OptimisticLockingUtil to default behavior
    OptimisticLockingUtil.saveWithRetry = jest.fn().mockImplementation(mockSaveWithRetry);
    OptimisticLockingUtil.publishVersionEvent = jest.fn().mockImplementation(realPublishVersionEvent);

    OptimisticLockingUtil.saveWithContext = jest.fn().mockImplementation(async (doc, req, operationName) => {
        const session = req?.dbSession;
        if (doc && typeof doc.save === 'function') {
            return await doc.save(session ? { session } : {});
        }
        return { ...doc, _id: doc.id || 'mock-id' };
    });

    OptimisticLockingUtil.updateMetadataWithRetry = jest.fn().mockImplementation(
        async (model: any, id: string, updateData: any, options: any = {}) => {
            const result = await model.findByIdAndUpdate(
                id,
                updateData,
                { new: true, omitUndefined: true, ...options }
            );
            if (!result) {
                throw new Error(`Document not found: ${id}`);
            }
            return result;
        }
    );

    OptimisticLockingUtil.updateWithContext = jest.fn().mockImplementation(
        async (model, id, updateData, req, operationName, options = {}) => {
            const session = req?.dbSession;
            const result = await model.findByIdAndUpdate(
                id,
                updateData,
                { new: true, omitUndefined: true, ...(session ? { session } : {}), ...options }
            );
            if (!result) {
                throw new Error(`Document not found: ${id}`);
            }
            return result;
        }
    );

    OptimisticLockingUtil.bulkWithRetry = jest.fn().mockImplementation(
        async (model: any, operations: any[], session?: any, operationName?: string) => {
            return {
                insertedCount: operations.filter((op: any) => op.insertOne).length,
                modifiedCount: operations.filter((op: any) => op.updateOne || op.updateMany).length,
                deletedCount: operations.filter((op: any) => op.deleteOne || op.deleteMany).length,
                matchedCount: operations.length
            };
        }
    );

    OptimisticLockingUtil.bulkWithContext = jest.fn().mockImplementation(
        async (model, operations, req, operationName, options = {}) => {
            return {
                insertedCount: operations.filter((op: any) => op.insertOne).length,
                modifiedCount: operations.filter((op: any) => op.updateOne || op.updateMany).length,
                deletedCount: operations.filter((op: any) => op.deleteOne || op.deleteMany).length,
                matchedCount: operations.length
            };
        }
    );

    // Reset NATS publish mock
    natsWrapper.client.publish = jest.fn().mockImplementation((subject: string, data: string, callback: () => void) => {
        if (callback) callback();
        return 'mock-guid-' + Math.random().toString(36).substr(2, 9);
    });
    
    // Reset logger
    Object.keys(logger).forEach(key => {
        (logger as any)[key] = jest.fn();
    });
    
    // Reset Redis wrapper — komutlari YENIDEN TANIMLAMADAN, yalnizca paylasilan
    // deponun icerigini bosaltarak. Yeniden tanimlamak `scan`/`keys`/`sAdd` gibi
    // komutlari eski closure'da birakip sessiz tutarsizlik uretiyordu
    // (bkz. `sharedMockStorage` notu).
    clearRedisMockStorage();
};

// Test Mock Verification Helpers
export const expectOutboxEventCreated = (mockOutboxConstructor: any, expectedEventType: string, expectedPayloadProps: any = {}) => {
    expect(mockOutboxConstructor).toHaveBeenCalledWith(
        expect.objectContaining({
            eventType: expectedEventType,
            payload: expect.objectContaining(expectedPayloadProps),
            status: 'pending'
        })
    );
};

export const expectOptimisticLockingSaved = (times: number = 1) => {
    expect(OptimisticLockingUtil.saveWithRetry).toHaveBeenCalledTimes(times);
};

// Common Test Patterns
export const commonTestPatterns = {
    // Event creation test helper
    expectEventPublished: (mockOutboxConstructor: any, eventType: string, payloadCheck: any = {}) => {
        expect(OptimisticLockingUtil.saveWithRetry).toHaveBeenCalled();
        expectOutboxEventCreated(mockOutboxConstructor, eventType, payloadCheck);
    },
    
    // Authentication test helper
    expectUnauthorized: (response: any) => {
        expect(response.status).toBe(401);
    },
    
    // Not found test helper
    expectNotFound: (response: any) => {
        expect(response.status).toBe(404);
    },
    
    // Bad request test helper
    expectBadRequest: (response: any) => {
        expect(response.status).toBe(400);
    },
    
    // Success test helper
    expectSuccess: (response: any, expectedStatus: number = 200) => {
        expect(response.status).toBe(expectedStatus);
        expect(response.body).toBeDefined();
    }
};

// Security Module Mocks - Constructor mockları ekliyoruz
export const SecurityValidator = jest.fn().mockImplementation((config: any) => ({
    validateRequest: jest.fn().mockImplementation((req: any, res: any, next: any) => {
        // Mock validation - always pass
        next();
    }),
    validateInput: jest.fn().mockReturnValue({ isValid: true, errors: [] }),
    sanitizeInput: jest.fn().mockImplementation((input: any) => input),
    validatePassword: jest.fn().mockReturnValue({ isValid: true, score: 4 }),
    validateEmail: jest.fn().mockReturnValue(true),
    validateSecurityHeaders: jest.fn().mockReturnValue(true),
    config
}));

export const RateLimiter = jest.fn().mockImplementation((redisClient: any, config: any) => ({
    checkRateLimit: jest.fn().mockResolvedValue({ 
        allowed: true, 
        remaining: 10, 
        resetTime: Date.now() + 60000 
    }),
    getRateLimitStatus: jest.fn().mockResolvedValue({
        remaining: 10,
        resetTime: Date.now() + 60000,
        limit: 100
    }),
    redisClient,
    config
}));

export const BruteForceProtection = jest.fn().mockImplementation((redisClient: any, config: any) => ({
    checkAttempt: jest.fn().mockResolvedValue({ 
        allowed: true, 
        remainingAttempts: 5,
        lockoutTime: null 
    }),
    recordAttempt: jest.fn().mockResolvedValue(undefined),
    resetAttempts: jest.fn().mockResolvedValue(undefined),
    getAttemptStatus: jest.fn().mockResolvedValue({
        attempts: 0,
        remainingAttempts: 5,
        isLocked: false,
        lockoutTime: null
    }),
    redisClient,
    config
}));

export const SecurityHeaders = jest.fn().mockImplementation((config: any) => ({
    setSecurityHeaders: jest.fn().mockImplementation((req: any, res: any, next: any) => {
        // Mock security headers middleware
        res.set({
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
            'X-XSS-Protection': '1; mode=block',
            'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
            'Content-Security-Policy': "default-src 'self'"
        });
        next();
    }),
    config
}));

export const SecurityManager = jest.fn().mockImplementation((config: any, modules: any) => ({
    initializeMiddleware: jest.fn().mockImplementation((app: any) => {
        // Mock middleware initialization
        return app;
    }),
    validateSecurityConfig: jest.fn().mockReturnValue(true),
    getSecurityStatus: jest.fn().mockReturnValue({
        validator: 'active',
        rateLimiter: 'active',
        bruteForceProtection: 'active',
        securityHeaders: 'active'
    }),
    modules,
    config
}));

// Factory functions for security modules (yeni pattern için)
export const createSecurityValidator = jest.fn().mockImplementation((config: any) => 
    new SecurityValidator(config)
);

export const createRateLimiter = jest.fn().mockImplementation((redisClient: any, config: any) => 
    new RateLimiter(redisClient, config)
);

export const createBruteForceProtection = jest.fn().mockImplementation((redisClient: any, config: any) => 
    new BruteForceProtection(redisClient, config)
);

export const createSecurityHeaders = jest.fn().mockImplementation((config: any) => 
    new SecurityHeaders(config)
);

export const createSecurityManager = jest.fn().mockImplementation((config: any, modules: any) => 
    new SecurityManager(config, modules)
);

// ✅ Global Test Cleanup System
let globalTimers: any[] = [];
let globalIntervals: any[] = [];

// Timer tracking için wrapper functions
export const setTimeoutTracked = (callback: Function, delay: number) => {
    const timer = setTimeout(callback, delay);
    globalTimers.push(timer);
    return timer;
};

export const setIntervalTracked = (callback: Function, delay: number) => {
    const interval = setInterval(callback, delay);
    globalIntervals.push(interval);
    return interval;
};

// Global cleanup function
export const cleanupTestEnvironment = async () => {
    try {
        // Clear all tracked timers
        globalTimers.forEach(timer => clearTimeout(timer));
        globalTimers = [];
        
        // Clear all tracked intervals
        globalIntervals.forEach(interval => clearInterval(interval));
        globalIntervals = [];
        
        // Force garbage collection if available
        if (global.gc) {
            global.gc();
        }
        
        // Small delay to let async operations complete
        await new Promise(resolve => setTimeout(resolve, 100));
        
        console.log('✅ Test environment cleanup completed');
    } catch (error) {
        console.error('❌ Test cleanup error:', error);
    }
};

// Jest global setup/teardown hooks
export const setupGlobalTestEnvironment = () => {
    // Override global setTimeout and setInterval to track them
    const originalSetTimeout = global.setTimeout;
    const originalSetInterval = global.setInterval;
    
    global.setTimeout = setTimeoutTracked as any;
    global.setInterval = setIntervalTracked as any;
    
    // Restore originals in cleanup
    return () => {
        global.setTimeout = originalSetTimeout;
        global.setInterval = originalSetInterval;
    };
};