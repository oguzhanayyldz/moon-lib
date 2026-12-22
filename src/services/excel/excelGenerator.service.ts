import * as ExcelJS from 'exceljs';

export interface ExcelValidation {
  type: 'list' | 'custom';
  formulae?: string[];  // For list: ['item1', 'item2'] or custom formula
  allowBlank?: boolean;
  showErrorMessage?: boolean;
  errorStyle?: 'stop' | 'warning' | 'information';  // 'stop' prevents manual input
  errorTitle?: string;
  error?: string;
  showInputMessage?: boolean;
  promptTitle?: string;
  prompt?: string;
}

export interface ExcelColumn {
  header: string;
  key: string;
  width?: number;
  style?: Partial<ExcelJS.Style>;
  numFmt?: string;  // Number format (e.g., 'dd/mm/yyyy hh:mm' for dates, '#,##0.00' for decimals)
  validation?: ExcelValidation;
  hidden?: boolean;  // For ID columns
  readOnly?: boolean;  // For read-only columns (price, stock, images, etc.)
}

export interface ExcelGeneratorOptions {
  worksheetName?: string;
  applyHeaderStyle?: boolean;
  freezeHeader?: boolean;
}

export interface SheetData {
  name: string;
  data: any[];
  columns: ExcelColumn[];
  options?: {
    applyHeaderStyle?: boolean;
    freezeHeader?: boolean;
  };
}

/** Excel'in satır içi açılır liste metni sınırı (virgüller dahil) */
const MAX_INLINE_LIST_LENGTH = 255;
const LIST_SHEET_NAME = '_ListValues';

export class ExcelGeneratorService {
  /**
   * Generate Excel file from data array
   */
  static async generateWorkbook(
    data: any[],
    columns: ExcelColumn[],
    options: ExcelGeneratorOptions = {}
  ): Promise<Buffer> {
    const {
      worksheetName = 'Data',
      applyHeaderStyle = true,
      freezeHeader = true
    } = options;

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Moon Project';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet(worksheetName);

    // Set columns
    worksheet.columns = columns.map(col => ({
      header: col.header,
      key: col.key,
      width: col.width || 15,
      style: col.style
    }));

    // Add rows
    worksheet.addRows(data);

    // Apply header styling
    if (applyHeaderStyle) {
      const headerRow = worksheet.getRow(1);
      headerRow.font = {
        bold: true,
        size: 14,  // Daha büyük ve okunaklı
        color: { argb: 'FFFFFFFF' }  // Beyaz yazı
      };
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF4472C4' }  // Excel default mavi (profesyonel)
      };
      headerRow.alignment = {
        vertical: 'middle',
        horizontal: 'center'
      };
      headerRow.height = 30;  // Header yüksekliği artırıldı

      // Kenarlıklar ekle (profesyonel görünüm)
      headerRow.border = {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'medium', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } }
      };
    }

    // Freeze header row
    if (freezeHeader) {
      worksheet.views = [{ state: 'frozen', ySplit: 1 }];
    }

    return await workbook.xlsx.writeBuffer() as unknown as Buffer;
  }

  /**
   * Generate template Excel (only headers, optional example rows)
   */
  static async generateTemplate(
    columns: ExcelColumn[],
    exampleRows?: any[]
  ): Promise<Buffer> {
    return this.generateWorkbook(exampleRows || [], columns, {
      worksheetName: 'Template',
      applyHeaderStyle: true
    });
  }

  /**
   * Generate Excel file with multiple sheets
   */
  static async generateMultiSheet(sheets: SheetData[]): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Moon Project';
    workbook.created = new Date();

    // Sınırı aşan listeler: satır içi metin → başvuru adresi (aynı liste tek sütun)
    const longLists = new Map<string, string>();

    for (const sheetData of sheets) {
      const {
        name,
        data,
        columns,
        options = {}
      } = sheetData;

      const {
        applyHeaderStyle = true,
        freezeHeader = true
      } = options;

      const worksheet = workbook.addWorksheet(name);

      // Set columns
      worksheet.columns = columns.map(col => ({
        header: col.header,
        key: col.key,
        width: col.width || 15,
        style: col.style,
        hidden: col.hidden || false
      }));

      // Add rows
      worksheet.addRows(data);

      // Auto-adjust column widths based on content and header
      worksheet.columns.forEach((column, colIndex) => {
        if (!column.key) return;

        const col = columns[colIndex];

        // Calculate optimal width based on header and content
        let maxLength = column.header?.toString().length || 10;

        // Check all data rows for this column
        data.forEach((row) => {
          const cellValue = row[column.key as string];
          if (cellValue != null) {
            const cellLength = cellValue.toString().length;
            if (cellLength > maxLength) {
              maxLength = cellLength;
            }
          }
        });

        // Set width with min 10, max 60, add padding of 3 for better readability
        // Use calculated width OR explicitly defined width (whichever is larger)
        const calculatedWidth = Math.min(Math.max(maxLength + 3, 10), 60);
        const explicitWidth = col.width || 0;

        column.width = Math.max(calculatedWidth, explicitWidth);
      });

      // Protect header row (row 1) - READ-ONLY for all columns
      // IMPORTANT: Use proper column letter conversion for 26+ columns (AA, AB, etc.)
      columns.forEach((_col, colIndex) => {
        const columnLetter = this.columnIndexToLetter(colIndex);
        const headerCell = worksheet.getCell(`${columnLetter}1`);
        headerCell.protection = { locked: true }; // Header always locked
      });

      // Apply column validations (dropdown lists) and read-only protection
      columns.forEach((col, colIndex) => {
        const columnLetter = this.columnIndexToLetter(colIndex); // A, B, C, ... AA, AB, ...
        const formulae = col.validation && this.resolveListFormulae(col.validation, longLists);
        const startRow = 2; // Data starts at row 2 (row 1 is header)
        const endRow = data.length + 1; // Last data row

        // Apply to all data cells in this column (including future rows)
        for (let row = startRow; row <= endRow + 1000; row++) { // +1000 for future rows
          const cell = worksheet.getCell(`${columnLetter}${row}`);

          // Apply number format if specified (important for dates, currencies, etc.)
          if (col.numFmt) {
            cell.numFmt = col.numFmt;
          }

          // Apply validation if exists
          if (col.validation) {
            cell.dataValidation = {
              type: col.validation.type,
              allowBlank: col.validation.allowBlank !== false,
              formulae: formulae || [],
              showErrorMessage: col.validation.showErrorMessage !== false,
              errorStyle: col.validation.errorStyle || 'stop',  // Default to 'stop' to prevent manual input
              errorTitle: col.validation.errorTitle || 'Invalid Value',
              error: col.validation.error || 'Please select a value from the list',
              showInputMessage: col.validation.showInputMessage || false,
              promptTitle: col.validation.promptTitle || undefined,
              prompt: col.validation.prompt || undefined
            };
          }

          // Apply read-only protection if specified
          if (col.readOnly) {
            // Cell protection (locked)
            cell.protection = { locked: true };

            // Gray background as visual hint
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFF0F0F0' }  // Light gray
            };
          } else {
            // Explicitly unlock editable cells
            cell.protection = { locked: false };
          }
        }
      });

      // Worksheet protection (only locked cells are protected)
      worksheet.protect('', {
        selectLockedCells: true,
        selectUnlockedCells: true,
        formatCells: false,
        formatColumns: true,  // Allow users to resize columns for better readability
        formatRows: false,
        insertRows: false,
        deleteRows: false,
        sort: false,
        autoFilter: false
      });

      // Apply header styling
      if (applyHeaderStyle) {
        const headerRow = worksheet.getRow(1);
        headerRow.font = {
          bold: true,
          size: 14,  // Daha büyük ve okunaklı
          color: { argb: 'FFFFFFFF' }  // Beyaz yazı
        };
        headerRow.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF4472C4' }  // Excel default mavi (profesyonel)
        };
        headerRow.alignment = {
          vertical: 'middle',
          horizontal: 'center'
        };
        headerRow.height = 30;  // Header yüksekliği artırıldı

        // Kenarlıklar ekle (profesyonel görünüm)
        headerRow.border = {
          top: { style: 'thin', color: { argb: 'FF000000' } },
          bottom: { style: 'medium', color: { argb: 'FF000000' } },
          left: { style: 'thin', color: { argb: 'FF000000' } },
          right: { style: 'thin', color: { argb: 'FF000000' } }
        };
      }

      // Freeze header row
      if (freezeHeader) {
        worksheet.views = [{ state: 'frozen', ySplit: 1 }];
      }
    }

    // Veri sayfalarından SONRA eklenir: sayfa sırasıyla okuyanlar etkilenmez
    if (longLists.size > 0) {
      const listSheet = workbook.addWorksheet(LIST_SHEET_NAME, { state: 'veryHidden' });
      Array.from(longLists.keys()).forEach((list, colIndex) => {
        list.split(',').forEach((item, rowIndex) => {
          listSheet.getCell(rowIndex + 1, colIndex + 1).value = item;
        });
      });
    }

    return await workbook.xlsx.writeBuffer() as unknown as Buffer;
  }

  /**
   * Generate multi-sheet template Excel
   */
  static async generateMultiSheetTemplate(
    templates: { name: string; columns: ExcelColumn[]; exampleRows?: any[] }[]
  ): Promise<Buffer> {
    const sheets: SheetData[] = templates.map(template => ({
      name: template.name,
      data: template.exampleRows || [],
      columns: template.columns,
      options: {
        applyHeaderStyle: true,
        freezeHeader: true
      }
    }));

    return this.generateMultiSheet(sheets);
  }

  /**
   * Helper: 255 karakteri aşan satır içi listeyi gizli sayfa başvurusuna çevirir.
   * Excel böyle bir dosyayı bozuk sayıp açılır listeyi siler.
   */
  private static resolveListFormulae(
    validation: ExcelValidation,
    longLists: Map<string, string>
  ): string[] | undefined {
    const inline = validation.formulae?.[0];
    if (validation.type !== 'list' || !inline?.startsWith('"') || inline.length - 2 <= MAX_INLINE_LIST_LENGTH) {
      return validation.formulae;
    }

    const list = inline.slice(1, -1);
    let reference = longLists.get(list);
    if (!reference) {
      const column = this.columnIndexToLetter(longLists.size);
      reference = `${LIST_SHEET_NAME}!$${column}$1:$${column}$${list.split(',').length}`;
      longLists.set(list, reference);
    }
    return [reference];
  }

  /**
   * Helper: Convert column index to Excel letter (supports 26+ columns)
   * Example: 0 -> A, 25 -> Z, 26 -> AA, 27 -> AB
   */
  private static columnIndexToLetter(index: number): string {
    let letter = '';
    while (index >= 0) {
      letter = String.fromCharCode((index % 26) + 65) + letter;
      index = Math.floor(index / 26) - 1;
    }
    return letter;
  }
}
