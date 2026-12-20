import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { NoFPublishedProviderMeta, NoFPublishedRule } from '../api/types';
import { NO_SPEC_2026_27_LINE, segmentColor, segmentTone } from '../lib/nofPublished';

export function SegmentBadge({
  segment,
  prefix = 'Segment',
  className = '',
}: {
  segment: number | null | undefined;
  prefix?: string;
  className?: string;
}) {
  return (
    <span className={`nofp-seg-badge ${segmentTone(segment)} ${className}`.trim()}>
      <span className="nofp-seg-dot" aria-hidden="true" />
      {segment === null || segment === undefined ? 'Not published' : `${prefix} ${segment}`}
    </span>
  );
}

export function SegmentSwatch({ segment }: { segment: number | null | undefined }) {
  if (segment === null || segment === undefined) {
    return <span className="nofp-swatch" style={{ background: segmentColor(segment) }} aria-hidden="true" />;
  }
  return (
    <span
      className={`nofp-swatch nofp-swatch--seg-${segment}`}
      style={{ background: segmentColor(segment) }}
      aria-hidden="true"
    >
      {segment}
    </span>
  );
}

export function RuleBlock({ rule, compact = false }: { rule: NoFPublishedRule | null; compact?: boolean }) {
  if (!rule) {
    return (
      <p className={`nofp-rule nofp-rule--missing${compact ? ' is-compact' : ''}`}>
        <span className="nofp-rule-tag">No scoring rule verified</span>{' '}
        <span className="nofp-rule-body">
          No verified scoring rule from the 2025/26 technical specification is held for this measure.{' '}
          <span className="nofp-rule-caveat">{NO_SPEC_2026_27_LINE}</span>
        </span>
      </p>
    );
  }
  return (
    <p className={`nofp-rule${compact ? ' is-compact' : ''}`}>
      <span className="nofp-rule-tag">
        {rule.year} technical specification rule · not the 2026/27 rule · spec {rule.spec_code}
      </span>{' '}
      <span className="nofp-rule-body">
        {rule.text}{' '}
        <a href={rule.source_url} target="_blank" rel="noreferrer">
          {rule.year} specification source ↗
        </a>
        <span className="nofp-rule-caveat">{NO_SPEC_2026_27_LINE}</span>
      </span>
    </p>
  );
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children} ↗
    </a>
  );
}

export function NoFProviderPicker({
  id,
  label,
  providers,
  value,
  onChange,
  placeholder = 'Choose a trust…',
  exclude = [],
}: {
  id: string;
  label: string;
  providers: NoFPublishedProviderMeta[];
  value: string;
  onChange: (code: string) => void;
  placeholder?: string;
  exclude?: string[];
}) {
  const sorted = [...providers]
    .filter((provider) => !exclude.includes(provider.code) || provider.code === value)
    .sort((left, right) => left.name.localeCompare(right.name, 'en-GB'));
  return (
    <div className="nofp-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{placeholder}</option>
        {sorted.map((provider) => (
          <option key={provider.code} value={provider.code}>
            {provider.name} ({provider.code})
            {provider.in_latest ? '' : ` · ${provider.latest_label} latest`}
          </option>
        ))}
      </select>
    </div>
  );
}

export function NoFStat({
  value,
  label,
  note,
  to,
  tone,
}: {
  value: ReactNode;
  label: string;
  note?: ReactNode;
  to?: string;
  tone?: 'accent' | 'signal';
}) {
  const body = (
    <>
      <b className={`nofp-stat-value${tone ? ` nofp-stat-value--${tone}` : ''}`}>{value}</b>
      <span className="nofp-stat-label">{label}</span>
      {note && <span className="nofp-stat-note">{note}</span>}
    </>
  );
  if (to) {
    return (
      <Link to={to} className="nofp-stat nofp-stat--link">
        {body}
      </Link>
    );
  }
  return <div className="nofp-stat">{body}</div>;
}

export function SourceNote({ children }: { children: ReactNode }) {
  return <p className="nofp-source-note">{children}</p>;
}
