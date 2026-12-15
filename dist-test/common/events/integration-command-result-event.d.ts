import { ResourceName } from "../types/resourceName";
import { Subjects } from "./subjects";
export interface IntegrationCommandResultEvent {
    subject: Subjects.IntegrationCommandResult;
    data: {
        requestId: string;
        user: string;
        platform: ResourceName;
        /** UC-4791: sonucun ait olduğu bağlantı kimliği. İsteğe bağlı: eski yayıncılar yazmaz, eski tüketiciler yok sayar. */
        settingsId?: string;
        command: string;
        success: boolean;
        error?: string | null;
        /** Toplu komutlarda (updatePrices/updateStocks) `result.summary: ItemSummary` taşır; success anlamı "komut koştu" */
        result?: any;
        timestamp: string;
    };
}
//# sourceMappingURL=integration-command-result-event.d.ts.map