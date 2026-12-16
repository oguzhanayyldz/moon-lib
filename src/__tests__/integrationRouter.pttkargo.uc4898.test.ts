/**
 * UC-4898 — ResourceName.PttCargo IntegrationRouter eşlemesi (Surat/Aras/Yurtici/HepsiJet/Mng ile tutarlı).
 * Eşleme olmazsa getIntegrationType varsayılan MarketPlace'e düşer ve komut yanlış konuya gider.
 */
import { ResourceName } from '../common/types/resourceName';
import { IntegrationRouter } from '../services/integrationRouter.service';
import { IntegrationType } from '../common/types/integration-type';

describe('UC-4898 PttKargo → Cargo', () => {
    it('PttKargo haritada Cargo olarak kayıtlı (varsayılan MarketPlace değil)', () => {
        expect((IntegrationRouter as any).PLATFORM_TYPE_MAP[ResourceName.PttCargo]).toBe(IntegrationType.Cargo);
        expect(IntegrationRouter.getIntegrationType(ResourceName.PttCargo)).toBe(IntegrationType.Cargo);
    });

    it('NATS subject ptt-kargo servisinin dinlediği konu', () => {
        expect(IntegrationRouter.getTargetSubject(IntegrationRouter.getIntegrationType(ResourceName.PttCargo), ResourceName.PttCargo))
            .toBe('integration:cargo:pttkargo:command'); // pttKargoCommand.listener.ts ile aynı
    });

    it('enum değeri sabit', () => {
        expect(ResourceName.PttCargo).toBe('PttKargo');
    });
});
