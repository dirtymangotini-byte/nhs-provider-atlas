import type { MeasureSource } from '../lib/dataDoor';

export function MeasureSourceLink({ source }: { source?: MeasureSource }) {
  if (!source) {
    return <span className="data-muted">Source not stated in this build</span>;
  }
  return (
    <a href={source.url} target="_blank" rel="noreferrer">
      {source.label} ↗
    </a>
  );
}
