import { CircuitBreakerState, CircuitBreakerConfig, CircuitBreakerMetrics } from '../common/types/api-client.types';
export interface CircuitBreakerExecuteOptions {
    /**
     * UC-3793: true dönerse hata KALICI sayılır (yeniden denemek anlamsız: kimlik, doğrulama...): sayaca
     * eklenmez, devreyi açmaz; ardışık GEÇİCİ hata sayacını da sıfırlamaz (başarı sayılmaz). Verilmezse
     * davranış değişmez.
     */
    isPermanentFailure?: (error: unknown) => boolean;
}
export declare class CircuitBreaker {
    private readonly config;
    private readonly serviceName;
    private state;
    private failureCount;
    private successCount;
    private lastFailureTime?;
    private lastSuccessTime?;
    private halfOpenCallCount;
    private halfOpenRound;
    constructor(config: CircuitBreakerConfig, serviceName: string);
    execute<T>(fn: () => Promise<T>, options?: CircuitBreakerExecuteOptions): Promise<T>;
    private shouldAttemptReset;
    private transitionToHalfOpen;
    private onSuccess;
    private onFailure;
    private isPermanentFailure;
    private isExpectedError;
    getMetrics(): CircuitBreakerMetrics;
    getCurrentState(): CircuitBreakerState;
    reset(): void;
    private logEvent;
}
//# sourceMappingURL=circuitBreaker.service.d.ts.map