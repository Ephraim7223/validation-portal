function formatExportDate(value: unknown): string {
  if (value == null || value === '') return '';
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-GB');
}

function cell(value: unknown): string {
  if (value == null) return '';
  let text =
    value instanceof Date ? formatExportDate(value) : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Spreadsheet-safe CSV. An empty row list still includes the header. */
export function toCsv(
  headers: string[],
  rows: Array<Record<string, unknown>>,
): string {
  const lines = [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => cell(row[header])).join(',')),
  ];
  return lines.join('\r\n');
}

export { formatExportDate };
