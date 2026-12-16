import type { CommandFailureKind } from '../common/events/integration-command-result-event';
export declare function classifyCommandFailure(error: unknown): CommandFailureKind;
/** Asıl hatayı sarmalayan hataya türünü yazar (mesaj ve nesne korunur); `createShipment` sarımı türü silmesin diye. */
export declare function withFailureKind<T extends Error>(wrapper: T, cause: unknown): T & {
    failureKind: CommandFailureKind;
};
/** Kesin ret: istek karşı tarafa hiç gitmedi ya da kesin reddedildi (ör. eksik kimlik bilgisi). */
export declare function rejectedCommandError(message: string): Error & {
    failureKind: CommandFailureKind;
};
//# sourceMappingURL=commandFailureKind.util.d.ts.map