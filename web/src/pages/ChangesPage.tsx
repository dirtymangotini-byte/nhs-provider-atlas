import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { publicDataUrl } from '../api/client';
import './ChangesPage.css';

type ProviderRow = {
  id: string;
  ods_code: string | null;
  cqc_location_id: string | null;
  name: string | null;
  type: string | null;
  sector: string | null;
  status: string | null;
  region: string | null;
};

type Change = {
  kind: string;
  key: string;
  name: string;
  old: ProviderRow | null;
  new: ProviderRow | null;
};

type ChangesPayload = {
  schema: string;
  generated_at: string;
  baseline: {
    provider_count: number;
    by_region: Record<string, number>;
    by_type: Record<string, number>;
    checksum: string;
  };
  previous: { generated_at: string | null; provider_count: number | null; checksum: string | null } | null;
  comparison: { available: boolean; method: string; note: string };
  summary: Record<string, number>;
  changes: Change[];
  note: string;
};

const KIND_LABELS: Record<string, string> = {
  added: 'Added',
  removed: 'Removed from the directory',
  closed: 'Marked closed',
  renamed: 'Renamed',
  type_changed: 'Type changed',
  region_changed: 'Region changed',
  status_changed: 'Status changed',
};

async function fetchProviderChanges(): Promise<ChangesPayload> {
  const response = await fetch(publicDataUrl('provider-changes.json'));
  if (!response.ok) throw new Error(`Could not load provider changes (${response.status})`);
  return (await response.json()) as ChangesPayload;
}

function CountTable({ title, rows }: { title: string; rows: Record<string, number> }) {
  const entries = Object.entries(rows).sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
  return (
    <section className="changes-counts" aria-label={title}>
      <h2 className="label">{title}</h2>
      <div className="table-wrap" tabIndex={0}>
        <table className="results-table changes-count-table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col" className="num">
                Providers
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map(([name, count]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td className="num">{count.toLocaleString('en-GB')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <span className="label">{label}</span>
      <p className="changes-field-value">{value || 'Not held'}</p>
    </div>
  );
}

function ChangeCard({ change }: { change: Change }) {
  const title = KIND_LABELS[change.kind] ?? change.kind;
  return (
    <article className="changes-item">
      <div className="changes-item-head">
        <span className={`changes-chip is-${change.kind}`}>{title}</span>
        <span className="mono fine">Provider {change.key}</span>
      </div>
      <h3>{change.name}</h3>
      <div className="changes-compare">
        <Field label="Before" value={change.old?.name ?? 'Not present'} />
        <Field label="After" value={change.new?.name ?? 'Not present'} />
        <Field
          label="Type"
          value={
            change.old?.type || change.new?.type
              ? `${change.old?.type ?? 'Not present'} → ${change.new?.type ?? 'Not present'}`
              : 'Not held'
          }
        />
        <Field
          label="Region"
          value={
            change.old?.region || change.new?.region
              ? `${change.old?.region ?? 'No region'} → ${change.new?.region ?? 'No region'}`
              : 'Not held'
          }
        />
        <Field
          label="Status"
          value={
            change.old?.status || change.new?.status
              ? `${change.old?.status ?? 'Not present'} → ${change.new?.status ?? 'Not present'}`
              : 'Not held'
          }
        />
      </div>
    </article>
  );
}

export function ChangesPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['provider-changes'],
    queryFn: fetchProviderChanges,
    staleTime: Infinity,
    retry: false,
  });

  if (isPending) {
    return (
      <div className="container page">
        <p className="eyebrow">Provider changes</p>
        <p className="lede">Loading the provider baseline…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container page">
        <p className="eyebrow">Provider changes</p>
        <h1 className="display">The provider baseline is not available.</h1>
        <p className="lede">
          The build has no <span className="mono">provider-changes.json</span> file. Run the provider
          change export to add it.
        </p>
      </div>
    );
  }

  const changeGroups = Object.entries(
    data.changes.reduce<Record<string, Change[]>>((groups, change) => {
      (groups[change.kind] ??= []).push(change);
      return groups;
    }, {}),
  );

  return (
    <div className="container page changes-page">
      <header className="page-head">
        <p className="eyebrow">Provider changes</p>
        <h1 className="display">What changed in the provider directory?</h1>
        <p className="lede">
          The directory is a snapshot. This page compares snapshots only when both are held. It does
          not infer a closure, a rename or a new provider from a gap in the data.
        </p>
      </header>

      <section className="changes-baseline-card" aria-label="Current baseline">
        <div>
          <span className="label">Baseline date</span>
          <b>{data.generated_at}</b>
        </div>
        <div>
          <span className="label">Providers</span>
          <b>{data.baseline.provider_count.toLocaleString('en-GB')}</b>
        </div>
        <div>
          <span className="label">Region groups</span>
          <b>{Object.keys(data.baseline.by_region).length}</b>
        </div>
        <div>
          <span className="label">Provider types</span>
          <b>{Object.keys(data.baseline.by_type).length}</b>
        </div>
        <div className="changes-baseline-checksum">
          <span className="label">Identity checksum</span>
          <code>{data.baseline.checksum}</code>
        </div>
      </section>

      {data.previous === null ? (
        <section className="changes-empty" role="note" aria-label="No earlier snapshot">
          <h2>Baseline only. No earlier snapshot is held, so no changes can be reported.</h2>
          <p>
            This is the first compact baseline. An empty change list here would be misleading, so
            the page shows no change table.
          </p>
          <p>
            To produce changes, write the current full snapshot with{' '}
            <code>--full-out /tmp/provider-snapshot.json</code>. On a later build, pass that file as{' '}
            <code>--previous /tmp/provider-snapshot.json</code>. The script then compares provider
            identities by id.
          </p>
          <p className="fine">
            The committed baseline holds counts and a checksum only. It is smaller than 2 KB. A full
            snapshot is not committed because it would be too large for the site.
          </p>
        </section>
      ) : (
        <section className="changes-snapshot" aria-label="Compared snapshots">
          <div>
            <span className="label">Previous snapshot</span>
            <p>
              {data.previous.generated_at ?? 'Date not held'} ·{' '}
              {(data.previous.provider_count ?? 0).toLocaleString('en-GB')} providers
            </p>
            {data.previous.checksum && <code>{data.previous.checksum}</code>}
          </div>
          <div>
            <span className="label">Current snapshot</span>
            <p>
              {data.generated_at} · {data.baseline.provider_count.toLocaleString('en-GB')} providers
            </p>
            <code>{data.baseline.checksum}</code>
          </div>
          <p className="fine">{data.comparison.method}</p>
        </section>
      )}

      {data.previous !== null && data.changes.length === 0 && (
        <section className="changes-empty" role="note" aria-label="No identity changes">
          <h2>Both snapshots hold the same provider identities.</h2>
          <p>No additions, removals, closures, renames or type and region changes were found.</p>
        </section>
      )}

      {changeGroups.length > 0 && (
        <section className="changes-results" aria-label="Provider changes">
          <div className="changes-results-head">
            <h2>Changes between the two snapshots</h2>
            <span className="fine">{data.changes.length.toLocaleString('en-GB')} entries</span>
          </div>
          {changeGroups.map(([kind, changes]) => (
            <div className="changes-group" key={kind}>
              <h3>
                {KIND_LABELS[kind] ?? kind} <span className="fine">({changes.length})</span>
              </h3>
              <div className="changes-list">
                {changes.map((change) => (
                  <ChangeCard change={change} key={`${change.kind}-${change.key}`} />
                ))}
              </div>
            </div>
          ))}
          <p className="fine changes-note">
            A provider missing from the current directory is labelled “removed”, not “closed”. A
            closure needs a published closed status. No row is created to fill a gap.
          </p>
        </section>
      )}

      <div className="changes-tables">
        <CountTable title="Providers by type" rows={data.baseline.by_type} />
        <CountTable title="Providers by region" rows={data.baseline.by_region} />
      </div>

      <section className="changes-method" aria-label="Method and limits">
        <h2 className="label">Method and limits</h2>
        {data.previous !== null && <p>{data.note}</p>}
        <p className="fine">{data.comparison.note}</p>
        <p className="fine">
          Source: committed provider directory from the NHS England Organisation Data Service and
          the Care Quality Commission. Open Government Licence v3.0. A provider can appear or
          disappear when a publisher changes its file, not only when care changes.
        </p>
      </section>
    </div>
  );
}
