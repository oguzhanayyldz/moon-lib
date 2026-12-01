import { Subjects } from "./subjects";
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
            /** UC-3162: silmenin nedeni (isteğe bağlı, additive). 'refetch': Tekrar Çek; tüketici dışarı gitmiş belgeye dokunmaz. */
            reason?: string;
        }[];
    };
}
//# sourceMappingURL=entity-deleted-event.d.ts.map