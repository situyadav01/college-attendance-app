import ExcelJS from "exceljs";
import { Readable } from "stream";

export type SheetRow = Record<string, string | number | boolean | null>;

function cellToPrimitive(value: ExcelJS.CellValue): string | number | boolean {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("text" in value && value.text !== undefined) return String(value.text);
    if ("result" in value && value.result !== undefined) return cellToPrimitive(value.result as ExcelJS.CellValue);
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((r) => r.text).join("");
    }
  }
  return String(value);
}

/**
 * Parses an uploaded .xlsx or .csv buffer into an array of header-keyed row objects
 * using ExcelJS (replaces vulnerable xlsx@0.18.5).
 */
export async function readSpreadsheetBuffer(
  buffer: Buffer,
  fileName = "upload.xlsx"
): Promise<SheetRow[]> {
  const wb = new ExcelJS.Workbook();
  const isCsv = /\.csv$/i.test(fileName);

  if (isCsv) {
    await wb.csv.read(Readable.from(buffer));
  } else {
    // Convert Buffer to ArrayBuffer-compatible slice for ExcelJS v4 typings on Node 22+
    const uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    await wb.xlsx.load(uint8.buffer.slice(uint8.byteOffset, uint8.byteOffset + uint8.byteLength) as ArrayBuffer);
  }

  const ws = wb.worksheets[0];
  if (!ws || ws.rowCount < 2) return [];

  const headerRow = ws.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headers[colNumber] = String(cellToPrimitive(cell.value)).trim();
  });

  const rows: SheetRow[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const obj: SheetRow = {};
    let hasValue = false;

    for (let c = 1; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      const val = cellToPrimitive(row.getCell(c).value);
      if (val !== "") hasValue = true;
      obj[key] = val;
    }

    if (hasValue) rows.push(obj);
  }

  return rows;
}

export async function buildXlsxFromAoA(
  aoaRows: Array<Array<string | number | boolean | null>>,
  sheetName = "Sheet1"
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  for (const r of aoaRows) {
    ws.addRow(r);
  }
  if (ws.rowCount > 0) {
    ws.getRow(1).font = { bold: true };
  }
  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}

export async function buildXlsxFromObjects(
  rows: Array<Record<string, unknown>>,
  sheetName = "Sheet1"
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);

  if (rows.length > 0) {
    const cols = Object.keys(rows[0]);
    ws.columns = cols.map((key) => ({ header: key, key, width: Math.max(12, key.length + 4) }));
    ws.getRow(1).font = { bold: true };
    for (const r of rows) {
      ws.addRow(r);
    }
  }

  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}
