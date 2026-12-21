import { fetchGlance, fetchManifest, fetchSources } from '../api/client';
import type { ManifestAtlas } from '../api/types';

export type EvidenceFigure = {
  id: string;
  name: string;
  value: number | string | null;
  unit: string;
  period: string | null;
  source: string;
  sourceUrl: string | null;
  denominator?: number | string | null;
  numerator?: number | string | null;
  note?: string | null;
  atlas?: ManifestAtlas | null;
};

export type EvidencePayload = {
  schema: 'atlas-evidence-figure/1';
  generated_at: string;
  atlas: ManifestAtlas | null;
  figure: EvidenceFigure;
  note: string;
};

export type AtlasSnapshot = {
  saved_at: string;
  version: string;
  commit: string;
  periods: Record<string, string>;
  source_refreshes: Record<string, string>;
};

const NOT_HELD_NOTE =
  'A null or missing field means the atlas does not hold that value. The atlas does not infer it.';

export const VIEW_SNAPSHOT_KEY = 'atlas.changeDigest.snapshots.v1';

export function readViewSnapshots(): Record<string, AtlasSnapshot> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(VIEW_SNAPSHOT_KEY) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, AtlasSnapshot>) : {};
  } catch {
    return {};
  }
}

export function writeViewSnapshot(viewId: string, snapshot: AtlasSnapshot): void {
  if (typeof window === 'undefined') return;
  const next = { ...readViewSnapshots(), [viewId]: snapshot };
  window.localStorage.setItem(VIEW_SNAPSHOT_KEY, JSON.stringify(next));
}

export function evidencePayload(
  figure: EvidenceFigure,
  atlas: ManifestAtlas | null = null,
): EvidencePayload {
  return {
    schema: 'atlas-evidence-figure/1',
    generated_at: new Date().toISOString(),
    atlas: atlas ?? figure.atlas ?? null,
    figure,
    note: NOT_HELD_NOTE,
  };
}

export function citationText(figure: EvidenceFigure, atlas: ManifestAtlas | null = null): string {
  const value = figure.value === null || figure.value === undefined ? 'Not held' : figure.value;
  const unit = figure.unit ? ` ${figure.unit}` : '';
  const period = figure.period ? ` (${figure.period})` : ' (period not held)';
  const source = figure.source || 'Source not held';
  const url = figure.sourceUrl ? `. ${figure.sourceUrl}` : '';
  const meta = atlas ?? figure.atlas;
  const version = meta ? ` Atlas v${meta.version} (${meta.commit}).` : '';
  return `${figure.name}: ${value}${unit}${period}. Source: ${source}${url}.${version}`.trim();
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

export function evidenceCsv(figure: EvidenceFigure, atlas: ManifestAtlas | null = null): string {
  const payload = evidencePayload(figure, atlas);
  const { figure: row } = payload;
  const rows: [string, string][] = [
    ['figure_id', row.id],
    ['name', row.name],
    ['value', row.value === null || row.value === undefined ? '' : String(row.value)],
    ['unit', row.unit],
    ['period', row.period ?? ''],
    ['numerator', row.numerator === null || row.numerator === undefined ? '' : String(row.numerator)],
    ['denominator', row.denominator === null || row.denominator === undefined ? '' : String(row.denominator)],
    ['source', row.source],
    ['source_url', row.sourceUrl ?? ''],
    ['note', row.note ?? ''],
    ['atlas_version', payload.atlas?.version ?? ''],
    ['atlas_commit', payload.atlas?.commit ?? ''],
    ['atlas_build_id', payload.atlas?.build_id ?? ''],
    ['generated_at', payload.generated_at],
    ['missing_value_note', payload.note],
  ];
  return ['field,value', ...rows.map(([key, value]) => `${csvCell(key)},${csvCell(value)}`)].join('\r\n') + '\r\n';
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function evidenceHtml(payload: EvidencePayload): string {
  const { figure } = payload;
  const rows: [string, string][] = [
    ['Value', figure.value === null || figure.value === undefined ? 'Not held' : String(figure.value)],
    ['Unit', figure.unit || 'Not held'],
    ['Period', figure.period ?? 'Not held'],
    ['Numerator', figure.numerator === null || figure.numerator === undefined ? 'Not held' : String(figure.numerator)],
    ['Denominator', figure.denominator === null || figure.denominator === undefined ? 'Not held' : String(figure.denominator)],
    ['Source', figure.source || 'Not held'],
    ['Source URL', figure.sourceUrl ?? 'Not held'],
    ['Note', figure.note ?? 'No note held'],
    ['Generated', payload.generated_at],
    ['Atlas version', payload.atlas ? `v${payload.atlas.version}` : 'Not held'],
    ['Commit', payload.atlas?.commit ?? 'Not held'],
    ['Build id', payload.atlas?.build_id ?? 'Not held'],
  ];

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(figure.name)} — evidence</title>
<style>
body{font:16px/1.5 Arial,sans-serif;color:#14201f;margin:32px;max-width:760px}
h1{font-size:24px;margin:0 0 4px}p{color:#41514f}
table{border-collapse:collapse;width:100%;margin-top:20px}
th,td{text-align:left;vertical-align:top;border-bottom:1px solid #ccd5d2;padding:8px 6px}
th{width:32%;font-weight:600}
small{display:block;margin-top:20px;color:#41514f}
</style></head><body>
<h1>${escapeHtml(figure.name)}</h1>
<p>Figure-level evidence from the NHS Provider Atlas.</p>
<table><tbody>
${rows.map(([key, val]) => `<tr><th scope="row">${escapeHtml(key)}</th><td>${escapeHtml(val)}</td></tr>`).join('')}
</tbody></table>
<p><small>${escapeHtml(payload.note)}</small></p>
</body></html>`;
}

export function openPrintWindow(title: string, html: string): boolean {
  if (typeof window === 'undefined') return false;
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  printWindow.opener = null;
  printWindow.document.write(html);
  printWindow.document.title = title;
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
  return true;
}

export function downloadText(filename: string, text: string, type = 'application/json'): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function figureSlug(figure: EvidenceFigure): string {
  return (
    figure.id
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'atlas-figure'
  );
}

export async function recordViewSnapshot(viewId: string): Promise<AtlasSnapshot> {
  const snapshot = await captureAtlasSnapshot();
  writeViewSnapshot(viewId, snapshot);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('atlas:change-snapshots'));
  }
  return snapshot;
}

export async function captureAtlasSnapshot(): Promise<AtlasSnapshot> {
  const [manifest, sources, glance] = await Promise.all([
    fetchManifest(),
    fetchSources(),
    fetchGlance(),
  ]);
  const periods: Record<string, string> = {};
  for (const measure of glance.measures) {
    if (measure.period) periods[measure.key] = measure.period;
  }
  const sourceRefreshes: Record<string, string> = {};
  for (const area of sources.work_areas) {
    if (area.status !== 'ingested') continue;
    const stamp = area.last_refresh || area.latest;
    if (stamp) sourceRefreshes[area.dataset] = stamp;
  }
  return {
    saved_at: new Date().toISOString(),
    version: manifest.atlas.version,
    commit: manifest.atlas.commit,
    periods,
    source_refreshes: sourceRefreshes,
  };
}
