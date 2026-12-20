import { APP_BUILD_DATE, APP_COMMIT, APP_VERSION, buildDateLabel } from './version';

export type CsvMeta = {
  source?: string | null;
  period?: string | null;
  note?: string | null;
};

function escapeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

/** Build a CSV with a small stamped header that names source, period and build. */
export function buildCsv(headers: string[], rows: unknown[][], meta: CsvMeta = {}): string {
  const lines: string[] = [];
  if (meta.source) lines.push(`# Source: ${meta.source.replace(/[\r\n]+/g, ' ')}`);
  if (meta.period) lines.push(`# Period: ${meta.period.replace(/[\r\n]+/g, ' ')}`);
  if (meta.note) lines.push(`# Note: ${meta.note.replace(/[\r\n]+/g, ' ')}`);
  lines.push(
    `# Atlas: v${APP_VERSION} · commit ${APP_COMMIT} · built ${buildDateLabel(APP_BUILD_DATE)}`,
  );
  lines.push(headers.map(escapeCell).join(','));
  for (const row of rows) lines.push(row.map(escapeCell).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

export function csvFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
  return `${slug || 'atlas'}.csv`;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: unknown[][],
  meta: CsvMeta = {},
): void {
  if (typeof document === 'undefined') return;
  const text = buildCsv(headers, rows, meta);
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = csvFilename(filename);
  link.click();
  URL.revokeObjectURL(url);
}
