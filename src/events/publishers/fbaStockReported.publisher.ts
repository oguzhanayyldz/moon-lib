import { Publisher, Subjects, FbaStockReportedEvent } from '../../common';
import { logger } from '../../services/logger.service';

/**
 * Amazon FBA stok okumasi publisher'i (UC-4818).
 * OrderProductCostAssignedPublisher ile ayni retry davranisi.
 */
export class FbaStockReportedPublisher extends Publisher<FbaStockReportedEvent> {
    subject: Subjects.FbaStockReported = Subjects.FbaStockReported;

    async publish(data: FbaStockReportedEvent['data']): Promise<void> {
        const maxRetries = 5;
        const retryDelay = 1000;

        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                await super.publish(data);
                return;
            } catch (error) {
                if (attempt === maxRetries) {
                    logger.error('Failed to publish FbaStockReported event after retries:', error);
                    throw error;
                }
                await new Promise(resolve => setTimeout(resolve, retryDelay * attempt));
            }
        }
    }
}
