/**
 * UC-2875 F-6 — ResourceName.Mng IntegrationRouter eşlemesi (Aras/Yurtici/HepsiJet ile tutarlı).
 * Eşleme olmazsa getIntegrationType varsayılan MarketPlace'e düşer.
 */
import { ResourceName } from '../common/types/resourceName';
import { IntegrationRouter } from '../services/integrationRouter.service';
import { IntegrationType } from '../common/types/integration-type';

describe('UC-2875 F-6 Mng → Cargo', () => {
    it('Mng haritada Cargo olarak kayıtlı (varsayılan MarketPlace değil)', () => {
        expect((IntegrationRouter as any).PLATFORM_TYPE_MAP[ResourceName.Mng]).toBe(IntegrationType.Cargo);
        expect(IntegrationRouter.getIntegrationType(ResourceName.Mng)).toBe(IntegrationType.Cargo);
    });

    it('NATS subject mng servisinin dinlediği konu', () => {
        expect(IntegrationRouter.getTargetSubject(IntegrationRouter.getIntegrationType(ResourceName.Mng), ResourceName.Mng))
            .toBe('integration:cargo:mng:command') // mngCommand.listener.ts:12 ile aynı;
    });
});
