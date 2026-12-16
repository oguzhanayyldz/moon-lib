import { Publisher, Subjects, FbaStockReportedEvent } from '../../common';
/**
 * Amazon FBA stok okumasi publisher'i (UC-4818).
 * OrderProductCostAssignedPublisher ile ayni retry davranisi.
 */
export declare class FbaStockReportedPublisher extends Publisher<FbaStockReportedEvent> {
    subject: Subjects.FbaStockReported;
    publish(data: FbaStockReportedEvent['data']): Promise<void>;
}
//# sourceMappingURL=fbaStockReported.publisher.d.ts.map