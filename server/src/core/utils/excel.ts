import ExcelJS from "exceljs";
import { Readable } from "stream";
import { neutralizeFormula } from "./safeOutput";

export type SheetRow = Record<string, string | number | boolean | null>;

const MAX_COLUMNS = 30;
const MAX_ROWS = 2000;
const MAX_CELL_CHARS = 500;
// ZIP magic bytes (PK\x03\x04) required for .xlsx archives
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

export function hasXlsxMagicBytes(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 4) return false;
  return ZIP_MAGIC.every((b, idx) => buffer[idx] === b);
}

function isProbablyCsvText(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 1024));
  // Reject binary control bytes (allow tab, LF, CR)
  for (let i = 0; i < sample.length; i++) {
    const byte = sample[i];
    if (byte === 0x00 || (byte < 0x09) || (byte > 0x0d && byte < 0x20)) return false;
  }
  return true;
}

function cellToPrimitive(value: ExcelJS.CellValue): string | number | boolean {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.slice(0, MAX_CELL_CHARS);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("text" in value && value.text !== undefined) return String(value.text).slice(0, MAX_CELL_CHARS);
    if ("result" in value && value.result !== undefined) return cellToPrimitive(value.result as ExcelJS.CellValue);
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((r) => r.text).join("").slice(0, MAX_CELL_CHARS);
    }
  }
  return String(value).slice(0, MAX_CELL_CHARS);
}

/**
 * Parses an uploaded .xlsx or .csv buffer into header-keyed row objects using ExcelJS.
 * Validates magic bytes, max column count, and max row count. In-memory only (no disk extraction).
 */
export async function readSpreadsheetBuffer(
  buffer: Buffer,
  fileName = "upload.xlsx"
): Promise<SheetRow[]> {
  const wb = new ExcelJS.Workbook();
  const isCsv = /\.csv$/i.test(fileName);

  if (isCsv) {
    if (!isProbablyCsvText(buffer)) {
      throw new Error("Invalid CSV file content (binary data detected)");
    }
    await wb.csv.read(Readable.from(buffer));
  } else {
    if (!hasXlsxMagicBytes(buffer)) {
      throw new Error("Invalid Excel file content (expected .xlsx archive header)");
    }
    const uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    await wb.xlsx.load(uint8.buffer.slice(uint8.byteOffset, uint8.byteOffset + uint8.byteLength) as ArrayBuffer);
  }

  const ws = wb.worksheets[0];
  if (!ws || ws.rowCount < 2) return [];
  if (ws.columnCount > MAX_COLUMNS) {
    throw new Error(`Too many columns (max ${MAX_COLUMNS})`);
  }
  if (ws.rowCount > MAX_ROWS + 1) {
    throw new Error(`Maximum ${MAX_ROWS} rows per upload`);
  }

  const headerRow = ws.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    if (colNumber <= MAX_COLUMNS) {
      headers[colNumber] = String(cellToPrimitive(cell.value)).trim();
    }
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
    ws.addRow(r.map((cell) => neutralizeFormula(cell)));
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
    ws.columns = cols.map((key) => ({ header: String(neutralizeFormula(key)), key, width: Math.max(12, key.length + 4) }));
    ws.getRow(1).font = { bold: true };
    for (const r of rows) {
      const sanitized: Record<string, unknown> = {};
      for (const key of cols) {
        sanitized[key] = neutralizeFormula(r[key]);
      }
      ws.addRow(sanitized);
    }
  }

  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}
