import { useQuery } from '@tanstack/react-query';
import { fetchNhsPublicOverview } from '../api/client';
import type { NhsPublicSourceRef } from '../api/nhs-public-types';
import './PublishedFreshness.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'not held';
  return value.toLocaleString('en-GB');
}

export function formatValue(value: number | null | undefined, places = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'not held';
  return value.toLocaleString('en-GB', {
    maximumFractionDigits: places,
    minimumFractionDigits: places,
  });
}

export function formatWhole(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'not held';
  return Math.round(value).toLocaleString('en-GB');
}

export function formatGbp(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'not held';
  return `£${value.toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return 'not held';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'not held';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  const date = parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const time = parsed.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
  return `${date}, ${time} UTC`;
}

export function periodYear(period: string | null | undefined): number | null {
  if (!period) return null;
  const matches = period.match(/(?:19|20)\d{2}/g);
  if (!matches || matches.length === 0) return null;
  return Math.max(...matches.map(Number));
}

export function isOlderPeriod(period: string | null | undefined, runDate: string | null | undefined): boolean {
  const year = periodYear(period);
  const runYear = periodYear(runDate);
  if (year === null || runYear === null) return false;
  return year < runYear;
}

export function periodLabel(period: string | null | undefined): string {
  if (!period) return 'not held';
  if (/^\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/.test(period)) {
    const [start, end] = period.split('/');
    return `${Number(start.slice(0, 4))} to ${Number(end.slice(0, 4))}`;
  }
  return period;
}

export function monthPeriodLabel(period: string | null | undefined): string {
  if (!period) return 'not held';
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return period;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : period;
}

function sourceName(url: string): string {
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split('/').filter(Boolean).pop() ?? parsed.host;
    return last.length > 42 ? `${last.slice(0, 39)}…` : last;
  } catch {
    return url.length > 42 ? `${url.slice(0, 39)}…` : url;
  }
}

export function SourceLine({ source }: { source: NhsPublicSourceRef | null | undefined }) {
  if (!source || source.source_urls.length === 0) {
    return <p className="fine published-source">Source: not held</p>;
  }
  return (
    <p className="fine published-source">
      Source:{' '}
      {source.source_urls.map((url, index) => (
        <span key={url}>
          {index > 0 ? ' · ' : ''}
          <a href={url} target="_blank" rel="noreferrer" title={url}>
            {sourceName(url)}
          </a>
        </span>
      ))}
      <span className="published-fetched">Fetched {formatDateTime(source.fetched_at)}</span>
    </p>
  );
}

export function PeriodBadge({
  period,
  runDate,
}: {
  period: string | null | undefined;
  runDate: string | null | undefined;
}) {
  const older = isOlderPeriod(period, runDate);
  return (
    <span className="published-period">
      <span className="published-period-value">Period: {periodLabel(period)}</span>
      {period && periodYear(period) !== null && (
        <span className={`health-status ${older ? 'is-stale' : 'is-current'}`}>
          {older ? 'Older period' : 'Current year'}
        </span>
      )}
    </span>
  );
}

export function FreshnessStrip() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['nhs-public-overview'],
    queryFn: fetchNhsPublicOverview,
    staleTime: Infinity,
  });

  if (isPending) {
    return (
      <section className="published-freshness" aria-label="Data freshness">
        <p className="fine">Loading the data freshness strip…</p>
      </section>
    );
  }

  if (isError || !data) {
    return (
      <section className="published-freshness" aria-label="Data freshness">
        <p className="fine">The published data summary is not available in this build.</p>
      </section>
    );
  }

  const manifest = data.manifest;
  return (
    <section className="published-freshness" aria-label="Data freshness">
      <div className="published-freshness-head">
        <div>
          <p className="eyebrow">Data freshness</p>
          <p className="published-freshness-run">
            Last pipeline run <b>{formatDateTime(manifest.run_date)}</b>
          </p>
        </div>
        <p className="fine">
          <a href={manifest.manifest_url} target="_blank" rel="noreferrer">
            Manifest
          </a>{' '}
          ·{' '}
          <a href={manifest.repo_url} target="_blank" rel="noreferrer">
            nhs-public-data repository
          </a>{' '}
          · {manifest.license} licence
        </p>
      </div>
      <div className="published-freshness-stats">
        <div>
          <b>{formatCount(manifest.dataset_file_count)}</b>
          <span>Parquet files</span>
        </div>
        <div>
          <b>{formatCount(manifest.raw_file_count)}</b>
          <span>Raw files</span>
        </div>
        <div>
          <b>{formatCount(manifest.rows)}</b>
          <span>Rows in total</span>
        </div>
        <div>
          <b>{formatCount(manifest.source_count)}</b>
          <span>Sources listed</span>
        </div>
      </div>
      <ul className="published-source-chips" aria-label="Rows by source">
        {data.sources.map((source) => (
          <li key={source.key} className={source.status === 'ok' ? '' : 'is-not-held'}>
            <b>{source.label}</b>{' '}
            {source.status === 'ok' ? (
              <span>{formatCount(source.rows)} rows</span>
            ) : (
              <span>not held</span>
            )}
          </li>
        ))}
      </ul>
      {data.sources
        .filter((source) => (source.rows_capped ?? 0) > 0)
        .map((source) => (
          <p className="health-note published-cap-note" key={`cap-${source.key}`}>
            <b>{source.label} row cap:</b> The collection hit its{' '}
            {formatCount(source.row_cap)} row cap for {source.label}, so{' '}
            {formatCount(source.rows_capped)} rows were not added. The{' '}
            {formatCount(source.rows)} rows shown are not the full total.
          </p>
        ))}
      {data.sources
        .filter((source) => (source.files_capped ?? 0) > 0)
        .map((source) => (
          <p className="health-note published-cap-note" key={`file-cap-${source.key}`}>
            <b>{source.label} tidy cap:</b> {formatCount(source.files_capped)} files reached the{' '}
            {formatCount(source.file_row_cap)}-row per-file cap. Their remaining rows were not
            parsed or counted, so the {formatCount(source.rows)} rows shown do not include them.
          </p>
        ))}
    </section>
  );
}
