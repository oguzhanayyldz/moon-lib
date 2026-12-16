import { Subjects } from "./subjects";
import { ResourceName } from "../types/resourceName";
import { OrderIntegrationStatusUpdated } from "../interfaces/order-integration-status-updated.interface";
export interface OrderIntegrationStatusUpdatedEvent {
    subject: Subjects.OrderIntegrationStatusUpdated;
    data: {
        requestId: string;
        userId: string;
        orders: OrderIntegrationStatusUpdated[];
        source?: ResourceName;
        timestamp?: Date;
        /** UC-4842: durumların çekildiği mağaza bağlantısı (`UserIntegrationSettings` kimliği). Yoksa tek mağaza davranışı. */
        settingsId?: string;
    };
}
//# sourceMappingURL=order-integration-status-updated-event.d.ts.map