"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FbaStockReportedPublisher = void 0;
const common_1 = require("../../common");
const logger_service_1 = require("../../services/logger.service");
/**
 * Amazon FBA stok okumasi publisher'i (UC-4818).
 * OrderProductCostAssignedPublisher ile ayni retry davranisi.
 */
class FbaStockReportedPublisher extends common_1.Publisher {
    constructor() {
        super(...arguments);
        this.subject = common_1.Subjects.FbaStockReported;
    }
    async publish(data) {
        const maxRetries = 5;
        const retryDelay = 1000;
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                await super.publish(data);
                return;
            }
            catch (error) {
                if (attempt === maxRetries) {
                    logger_service_1.logger.error('Failed to publish FbaStockReported event after retries:', error);
                    throw error;
                }
                await new Promise(resolve => setTimeout(resolve, retryDelay * attempt));
            }
        }
    }
}
exports.FbaStockReportedPublisher = FbaStockReportedPublisher;
//# sourceMappingURL=fbaStockReported.publisher.js.map