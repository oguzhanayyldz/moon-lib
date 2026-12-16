import type { CommandFailureKind } from '../common/events/integration-command-result-event';

/**
 * UC-5075: kargo/platform komut hatasının türünü belirler. İdempotent olmayan komutta (createShipment) belirsiz hata
 * "işlem karşı tarafta yapılmış olabilir" demektir; tüketici başka yere ikinci istek atmamalıdır.
 *
 * Kesin ret (`rejected`): açık `failureKind: 'rejected'`; tipli hata türü doğrulama/kimlik/yetki; 4xx (408, 409, 429 hariç).
 * Belirsiz (`uncertain`): geri kalan her şey — zaman aşımı, ağ, hız sınırı, 5xx, türü bilinmeyen hata.
 * Sarılmış hatada `cause` zinciri izlenir.
 */
const REJECTED_ERROR_TYPES = new Set(['VALIDATION_ERROR', 'AUTH_ERROR', 'CANCEL_NOT_AUTHORIZED', 'LABEL_ALREADY_ISSUED']);
const UNCERTAIN_ERROR_TYPES = new Set(['TIMEOUT', 'NETWORK_ERROR', 'RATE_LIMIT']);
const UNCERTAIN_CLIENT_STATUSES = new Set([408, 409, 429]);
const MAX_CAUSE_DEPTH = 5;

export function classifyCommandFailure(error: unknown): CommandFailureKind {
    let current: unknown = error;
    for (let depth = 0; depth < MAX_CAUSE_DEPTH && current && typeof current === 'object'; depth++) {
        const candidate = current as { failureKind?: unknown; type?: unknown; statusCode?: unknown; cause?: unknown };
        if (candidate.failureKind === 'rejected' || candidate.failureKind === 'uncertain') return candidate.failureKind;
        if (candidate.failureKind !== undefined) return 'uncertain';
        if (typeof candidate.type === 'string') {
            if (REJECTED_ERROR_TYPES.has(candidate.type)) return 'rejected';
            if (UNCERTAIN_ERROR_TYPES.has(candidate.type)) return 'uncertain';
        }
        if (typeof candidate.statusCode === 'number' && candidate.statusCode >= 400 && candidate.statusCode < 500) {
            // 408 zaman aşımı, 409 «zaten var» (karşıda açılmış iş olabilir), 429 hız sınırı: kesin ret değil
            return UNCERTAIN_CLIENT_STATUSES.has(candidate.statusCode) ? 'uncertain' : 'rejected';
        }
        current = candidate.cause;
    }
    return 'uncertain';
}

/** Asıl hatayı sarmalayan hataya türünü yazar (mesaj ve nesne korunur); `createShipment` sarımı türü silmesin diye. */
export function withFailureKind<T extends Error>(wrapper: T, cause: unknown): T & { failureKind: CommandFailureKind } {
    return Object.assign(wrapper, { failureKind: classifyCommandFailure(cause) });
}

/** Kesin ret: istek karşı tarafa hiç gitmedi ya da kesin reddedildi (ör. eksik kimlik bilgisi). */
export function rejectedCommandError(message: string): Error & { failureKind: CommandFailureKind } {
    return Object.assign(new Error(message), { failureKind: 'rejected' as CommandFailureKind });
}
