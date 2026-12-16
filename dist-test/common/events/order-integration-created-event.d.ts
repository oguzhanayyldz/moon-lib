import { Subjects } from "./subjects";
import { ResourceName } from "../types/resourceName";
import { OrderIntegrationCreated } from "../interfaces/order-integration-created.interface";
export interface OrderIntegrationCreatedEvent {
    subject: Subjects.OrderIntegrationCreated;
    data: {
        requestId: string;
        userId: string;
        orders: OrderIntegrationCreated[];
        source?: ResourceName;
        timestamp?: Date;
        /** UC-1532: geçmiş aktarımı (backfill) işinden gelen parti; orders canlı alım gecikmesi metriğine katmaz. Yoksa canlı. */
        backfill?: boolean;
        /**
         * UC-3162: "Tekrar Çek" partisi (isteğe bağlı, additive). true: platform veriyi gerçekten döndürdü; orders aynı kilit içinde
         * önce doğrular, sonra eski siparişi siler (EntityDeleted `reason: 'refetch'`) ve yenisini yaratır. Yoksa normal alım.
         */
        refetch?: boolean;
        /** UC-4842: partinin çekildiği mağaza bağlantısı (`UserIntegrationSettings` kimliği). Yoksa tek mağaza davranışı. */
        settingsId?: string;
    };
}
//# sourceMappingURL=order-integration-created-event.d.ts.map