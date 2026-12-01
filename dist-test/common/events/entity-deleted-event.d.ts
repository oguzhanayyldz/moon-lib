import { Subjects } from "./subjects";
/**
 * UC-3162: EntityDeleted silme nedeni. 'refetch': Tekrar Çek (orders eski siparişi çekme başarılı olunca siler);
 * tüketici dışarı gitmiş (ERP/kargo) belgeye dokunmaz. Yayıncı bu sabiti kullanır, literal yazılmaz.
 */
export declare const ENTITY_DELETED_REASON_REFETCH: "refetch";
export type EntityDeletedReason = typeof ENTITY_DELETED_REASON_REFETCH;
export interface EntityDeletedEvent {
    subject: Subjects.EntityDeleted;
    data: {
        entity: string;
        list: {
            id: string;
            entity: string;
            timestamp: string;
            userId?: string;
            metadata?: any;
            /**
             * UC-3162: silmenin nedeni (isteğe bağlı, additive). Tipi EntityDeletedReason; tel üzerinden gelen değer için
             * tüketici `=== ENTITY_DELETED_REASON_REFETCH` ile karşılaştırır (bilinmeyen değer yok sayılır).
             */
            reason?: EntityDeletedReason;
        }[];
    };
}
//# sourceMappingURL=entity-deleted-event.d.ts.map