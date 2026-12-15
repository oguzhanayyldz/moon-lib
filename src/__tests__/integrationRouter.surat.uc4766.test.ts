/**
 * UC-4766 — ResourceName.Surat IntegrationRouter eşlemesi (Aras/Yurtici/HepsiJet/Mng ile tutarlı).
 * Eşleme olmazsa getIntegrationType varsayılan MarketPlace'e düşer ve komut yanlış konuya gider.
 */
import { ResourceName } from '../common/types/resourceName';
import { IntegrationRouter } from '../services/integrationRouter.service';
import { IntegrationType } from '../common/types/integration-type';

describe('UC-4766 Surat → Cargo', () => {
    it('Surat haritada Cargo olarak kayıtlı (varsayılan MarketPlace değil)', () => {
        expect((IntegrationRouter as any).PLATFORM_TYPE_MAP[ResourceName.Surat]).toBe(IntegrationType.Cargo);
        expect(IntegrationRouter.getIntegrationType(ResourceName.Surat)).toBe(IntegrationType.Cargo);
    });

    it('NATS subject surat servisinin dinlediği konu', () => {
        expect(IntegrationRouter.getTargetSubject(IntegrationRouter.getIntegrationType(ResourceName.Surat), ResourceName.Surat))
            .toBe('integration:cargo:surat:command'); // suratCommand.listener.ts ile aynı
    });

    it('enum değeri servis adıyla uyumlu', () => {
        expect(ResourceName.Surat).toBe('Surat');
    });
});
