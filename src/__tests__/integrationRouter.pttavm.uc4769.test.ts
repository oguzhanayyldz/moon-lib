/**
 * UC-4769 — ResourceName.PttAvm IntegrationRouter eşlemesi (Pazarama/Idefix ile tutarlı, MarketPlace).
 * MarketPlace varsayılan düştüğü için eşlemenin AÇIKÇA haritada olması ayrıca doğrulanır.
 */
import { ResourceName } from '../common/types/resourceName';
import { IntegrationRouter } from '../services/integrationRouter.service';
import { IntegrationType } from '../common/types/integration-type';

describe('UC-4769 PttAvm → MarketPlace', () => {
    it('PttAvm haritada MarketPlace olarak açıkça kayıtlı', () => {
        expect((IntegrationRouter as any).PLATFORM_TYPE_MAP[ResourceName.PttAvm]).toBe(IntegrationType.MarketPlace);
        expect(IntegrationRouter.getIntegrationType(ResourceName.PttAvm)).toBe(IntegrationType.MarketPlace);
    });

    it('NATS subject pttavm servisinin dinlediği konu', () => {
        expect(IntegrationRouter.getTargetSubject(IntegrationRouter.getIntegrationType(ResourceName.PttAvm), ResourceName.PttAvm))
            .toBe('integration:marketplace:pttavm:command'); // pttavmCommand.listener.ts ile aynı
    });

    it('Surat ve PttAvm birlikte durur (#210 ile birleşim kaybı yok)', () => {
        expect(ResourceName.PttAvm).toBe('PttAvm');
        expect(ResourceName.Surat).toBe('Surat');
        expect(IntegrationRouter.getIntegrationType(ResourceName.Surat)).toBe(IntegrationType.Cargo);
    });
});
