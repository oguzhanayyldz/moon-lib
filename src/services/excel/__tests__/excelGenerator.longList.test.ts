import { ExcelGeneratorService } from '../excelGenerator.service';
import * as ExcelJS from 'exceljs';

/** Excel satır içi açılır liste metnini 255 karakterle sınırlar; aşan liste dosyayı bozar. */
const load = async (lists: string[][]) => {
  const buffer = await ExcelGeneratorService.generateMultiSheet(
    lists.map((items, index) => ({
      name: `Sheet${index + 1}`,
      data: [],
      columns: [{ header: 'S', key: 's', validation: { type: 'list' as const, formulae: [`"${items.join(',')}"`] } }]
    }))
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  return workbook;
};

const formulaOf = (workbook: ExcelJS.Workbook, sheet: string) =>
  String(workbook.getWorksheet(sheet)!.getCell('A2').dataValidation.formulae![0]);

/** Virgüller dahil tam `total` karakter eden liste */
const itemsOf = (total: number) => {
  const items = Array.from({ length: 25 }, (_, i) => `v${String(i).padStart(2, '0')}xxxxx`);
  items.push('y'.repeat(total - items.join(',').length - 1));
  return items;
};

describe('ExcelGeneratorService — 255 karakteri aşan açılır liste', () => {
  it('255 karakterlik liste satır içi kalır, ek sayfa açılmaz', async () => {
    const workbook = await load([itemsOf(255)]);

    expect(formulaOf(workbook, 'Sheet1')).toBe(`"${itemsOf(255).join(',')}"`);
    expect(workbook.worksheets.map(w => w.name)).toEqual(['Sheet1']);
  });

  it('256 karakterlik liste gizli sayfaya taşınır; tüm değerler sırayla korunur', async () => {
    const items = itemsOf(256);
    const workbook = await load([items]);

    expect(formulaOf(workbook, 'Sheet1')).toBe(`_ListValues!$A$1:$A$${items.length}`);
    const listSheet = workbook.getWorksheet('_ListValues')!;
    expect(listSheet.state).toBe('veryHidden');
    expect((listSheet.getColumn(1).values as string[]).slice(1)).toEqual(items);
  });

  it('veri sayfalarının sırası bozulmaz; aynı liste bir kez, farklı liste ayrı sütuna yazılır', async () => {
    const first = itemsOf(300);
    const second = itemsOf(400);
    const workbook = await load([first, first, second]);

    expect(workbook.worksheets.map(w => w.name)).toEqual(['Sheet1', 'Sheet2', 'Sheet3', '_ListValues']);
    expect(formulaOf(workbook, 'Sheet2')).toBe(formulaOf(workbook, 'Sheet1'));
    expect(formulaOf(workbook, 'Sheet3')).toBe(`_ListValues!$B$1:$B$${second.length}`);
  });
});
