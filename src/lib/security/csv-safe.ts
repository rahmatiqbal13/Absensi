/**
 * Neutralises spreadsheet formulas in exported text (CSV / formula injection):
 * a cell starting with = + - @ (or tab / CR) is run by Excel as a formula, so
 * a name or note like `=HYPERLINK("http://…")` typed by a user could act on
 * whoever opens the export. Such cells get a leading apostrophe, which Excel
 * shows as plain text. Numbers are passed through untouched (negative values).
 */
export function csvSafe(value: string | number): string {
  if (typeof value === "number") return String(value);
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
