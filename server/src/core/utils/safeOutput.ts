const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV/XLSX) by prefixing cells
 * that begin with =, +, -, @, tab, or carriage return with a single quote.
 */
export function neutralizeFormula<T>(value: T): T | string {
  if (typeof value !== "string") return value;
  if (!value.length) return value;
  return FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
}

/**
 * RFC-4180 CSV escaping with formula-injection neutralization.
 */
export function csvEscape(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = neutralizeFormula(raw);
  return `"${String(safe).replace(/"/g, '""')}"`;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Escapes dynamic text before interpolation into HTML email templates.
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
}
