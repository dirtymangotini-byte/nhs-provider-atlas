import type { TrustSummary } from '../api/types';
import type { MeasureSource } from '../lib/dataDoor';
import { MeasureSourceLink } from './MeasureSourceLink';

export function InsightsTrustSelect({
  trusts,
  value,
  onChange,
  label = 'Trust',
  id = 'insights-trust',
}: {
  trusts: TrustSummary[];
  value: string;
  onChange: (code: string) => void;
  label?: string;
  id?: string;
}) {
  const ordered = [...trusts].sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
  return (
    <label className="insights-field" htmlFor={id}>
      <span>{label}</span>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {ordered.map((trust) => (
          <option key={trust.code} value={trust.code}>
            {trust.name} ({trust.code})
          </option>
        ))}
      </select>
    </label>
  );
}

export function InsightsMeasureSource({
  source,
  compact = false,
}: {
  source?: MeasureSource;
  compact?: boolean;
}) {
  if (!source) {
    return <span className="insights-small">Source not stated in this build</span>;
  }
  if (!compact) return <MeasureSourceLink source={source} />;
  return (
    <a href={source.url} target="_blank" rel="noreferrer" aria-label={`Source: ${source.label}`}>
      Source ↗
    </a>
  );
}
