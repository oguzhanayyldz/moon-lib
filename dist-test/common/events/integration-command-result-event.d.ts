import { ResourceName } from "../types/resourceName";
import { Subjects } from "./subjects";
/**
 * UC-5075: başarısız komutun türü.
 * - `rejected`: karşı taraf isteği kesin reddetti, işlem orada yapılmadı (yeniden denemek ya da başka yere yollamak güvenli).
 * - `uncertain`: sonuç bilinmiyor (zaman aşımı, ağ hatası, 5xx); işlem karşı tarafta gerçekleşmiş olabilir.
 * Alan yoksa (eski yayıncı) tüketici `uncertain` saymalıdır.
 */
export type CommandFailureKind = 'rejected' | 'uncertain';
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
        /** UC-5075: yalnız `success: false` iken anlamlıdır. İsteğe bağlı: eski yayıncılar yazmaz, tüketici yoksa `uncertain` sayar. */
        failureKind?: CommandFailureKind;
        /** Toplu komutlarda (updatePrices/updateStocks) `result.summary: ItemSummary` taşır; success anlamı "komut koştu" */
        result?: any;
        timestamp: string;
    };
}
//# sourceMappingURL=integration-command-result-event.d.ts.map