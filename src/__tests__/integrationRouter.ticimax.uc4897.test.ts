/**
 * UC-4897 — ResourceName.Ticimax IntegrationRouter eşlemesi (TSoft/IdeaSoft/Ikas ile tutarlı).
 * Eşleme olmazsa getIntegrationType varsayılan MarketPlace'e düşer ve komut yanlış konuya gider.
 */
import { ResourceName } from '../common/types/resourceName';
import { IntegrationRouter } from '../services/integrationRouter.service';
import { IntegrationType } from '../common/types/integration-type';

describe('UC-4897 Ticimax → Ecommerce', () => {
    it('Ticimax haritada Ecommerce olarak kayıtlı (varsayılan MarketPlace değil)', () => {
        expect((IntegrationRouter as any).PLATFORM_TYPE_MAP[ResourceName.Ticimax]).toBe(IntegrationType.Ecommerce);
        expect(IntegrationRouter.getIntegrationType(ResourceName.Ticimax)).toBe(IntegrationType.Ecommerce);
    });

    it('NATS subject ticimax servisinin dinlediği konu', () => {
        expect(IntegrationRouter.getTargetSubject(IntegrationRouter.getIntegrationType(ResourceName.Ticimax), ResourceName.Ticimax))
            .toBe('integration:ecommerce:ticimax:command'); // ticimaxCommand.listener.ts ile aynı
    });

    it('enum değeri servis adıyla uyumlu', () => {
        expect(ResourceName.Ticimax).toBe('Ticimax');
    });
});
