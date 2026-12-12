/** Chart colours. The values live as CSS tokens in styles/tokens.css. */
export const CHART = {
  accent: 'var(--chart-accent)',
  strong: 'var(--chart-strong)',
  mid: 'var(--chart-mid)',
  soft: 'var(--chart-soft)',
  pale: 'var(--chart-pale)',
  mist: 'var(--chart-mist)',
  signal: 'var(--chart-signal)',
  signalDeep: 'var(--chart-signal-deep)',
  muted: 'var(--chart-muted)',
  axis: 'var(--chart-axis)',
  grid: 'var(--chart-grid)',
  paper: 'var(--paper)',
  ink: 'var(--ink)',
} as const;

export const CHART_RAMP = [CHART.accent, CHART.strong, CHART.mid, CHART.soft, CHART.pale, CHART.mist] as const;

export function chartTone(index: number): string {
  return CHART_RAMP[index % CHART_RAMP.length];
}
