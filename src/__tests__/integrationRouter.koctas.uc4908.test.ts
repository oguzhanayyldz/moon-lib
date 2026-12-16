/**
 * UC-4908 — ResourceName.Koctas IntegrationRouter eşlemesi (Idefix/Pazarama ile tutarlı, MarketPlace).
 */
import { ResourceName } from '../common/types/resourceName';
import { IntegrationRouter } from '../services/integrationRouter.service';
import { IntegrationType } from '../common/types/integration-type';

describe('UC-4908 Koctas → MarketPlace', () => {
    it('Koctas haritada MarketPlace olarak açıkça kayıtlı', () => {
        expect((IntegrationRouter as any).PLATFORM_TYPE_MAP[ResourceName.Koctas]).toBe(IntegrationType.MarketPlace);
        expect(IntegrationRouter.getIntegrationType(ResourceName.Koctas)).toBe(IntegrationType.MarketPlace);
    });

    it('NATS subject koctas servisinin dinlediği konu', () => {
        expect(IntegrationRouter.getTargetSubject(IntegrationRouter.getIntegrationType(ResourceName.Koctas), ResourceName.Koctas))
            .toBe('integration:marketplace:koctas:command'); // koctasCommand.listener.ts ile aynı
    });
});
