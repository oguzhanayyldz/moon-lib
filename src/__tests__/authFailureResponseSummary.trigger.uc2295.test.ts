import type { AuthFailureResponseSummary, IntegrationAuthFailureExceededEvent } from '../common/events/integration-auth-failure-exceeded-event';
import { summarizeAuthFailureResponse } from '../utils/authFailureResponseSummary.util';

/**
 * UC-2295: AuthFailureResponseSummary'ye isteğe bağlı `trigger` alanı (tetiklenmiş yoklamanın nedeni).
 * Alan opsiyonel ve geriye uyumlu: eski yayıncılar göndermez, summarize çıktısı değişmez.
 */
describe('AuthFailureResponseSummary.trigger (UC-2295)', () => {
    it('trigger taşıyan özet olayın lastErrorResponse alanına atanabilir', () => {
        const summary: AuthFailureResponseSummary = { status: 403, trigger: 'credential-probe' };
        const data: IntegrationAuthFailureExceededEvent['data'] = {
            userId: 'u', integrationId: 'i', integrationName: 'hepsiburada', failureCount: 3,
            lastErrorStatus: 403, timestamp: new Date(0), lastErrorResponse: summary
        };
        expect(data.lastErrorResponse?.trigger).toBe('credential-probe');
    });

    it('summarizeAuthFailureResponse çıktısı trigger içermez (geriye uyumlu)', () => {
        const summary = summarizeAuthFailureResponse({ status: 403, data: 'x' });
        expect(summary).toEqual({ status: 403, bodySnippet: 'x' });
        expect(summary).not.toHaveProperty('trigger');
    });
});
