import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchSearchIndex } from '../api/client';
import type { SearchIndex } from '../api/types';
import { ALL_NAV_GROUPS } from '../lib/navigation';
import { useDebouncedValue } from '../lib/useDebounced';
import './health-pages.css';

export type SearchKind = 'all' | 'pages' | 'trusts' | 'measures' | 'datasets';

export type SearchPageEntry = {
  label: string;
  path: string;
  group: string;
};

export type SearchResult = {
  key: string;
  label: string;
  col1: string;
  col2: string;
  href: string;
  searchText: string;
};

export type SearchResultGroups = {
  pages: SearchResult[];
  trusts: SearchResult[];
  measures: SearchResult[];
  datasets: SearchResult[];
};

const KIND_LABEL: Record<SearchKind, string> = {
  all: 'All results',
  pages: 'Pages',
  trusts: 'Trusts',
  measures: 'Measures',
  datasets: 'Datasets',
};

const STATUS_LABEL: Record<string, string> = {
  ok: 'Held',
  empty: 'No numeric values',
  failed: 'Failed to parse',
  skipped_oversize: 'Over 50 MB guard',
};

/** Every menu/sitemap route, with the same path kept once. */
export function pageEntries(): SearchPageEntry[] {
  const seen = new Set<string>();
  const entries: SearchPageEntry[] = [];
  for (const group of ALL_NAV_GROUPS) {
    for (const [label, path] of group.links) {
      if (seen.has(path)) continue;
      seen.add(path);
      entries.push({ label, path, group: group.title });
    }
  }
  return entries;
}

/** Turn the compact static index into searchable result rows. */
export function buildSearchGroups(index: SearchIndex): SearchResultGroups {
  const pages: SearchResult[] = pageEntries().map((entry) => ({
    key: `page:${entry.path}`,
    label: entry.label,
    col1: entry.path,
    col2: entry.group,
    href: entry.path,
    searchText: `${entry.label} ${entry.path} ${entry.group}`.toLowerCase(),
  }));

  const trusts: SearchResult[] = index.trusts.map(([code, name, region, icb, typeLabel]) => ({
    key: `trust:${code}`,
    label: name,
    col1: code,
    col2: [region, icb, typeLabel].filter(Boolean).join(' · '),
    href: `/trusts/${encodeURIComponent(code)}`,
    searchText: [code, name, region, icb, typeLabel].join(' ').toLowerCase(),
  }));

  const seenMeasures = new Set<string>();
  const measures: SearchResult[] = [];
  for (const [id, label, unit, theme] of index.curated) {
    if (seenMeasures.has(id)) continue;
    seenMeasures.add(id);
    measures.push({
      key: `measure:${id}`,
      label,
      col1: unit,
      col2: [theme, 'Curated measure'].filter(Boolean).join(' · '),
      href: `/data/metric?metric=${encodeURIComponent(id)}`,
      searchText: [id, label, unit, theme, 'curated measure'].join(' ').toLowerCase(),
    });
  }
  for (const [id, label, unit, dataset] of index.coverage) {
    if (seenMeasures.has(id)) continue;
    seenMeasures.add(id);
    measures.push({
      key: `measure:${id}`,
      label,
      col1: unit,
      col2: [dataset, 'NHS England measure'].filter(Boolean).join(' · '),
      href: '/metrics',
      searchText: [id, label, unit, dataset, 'nhs england measure'].join(' ').toLowerCase(),
    });
  }
  for (const [id, label, unit, page, pageLabel] of index.gapMetrics ?? []) {
    if (seenMeasures.has(id)) continue;
    seenMeasures.add(id);
    measures.push({
      key: `measure:${id}`,
      label,
      col1: unit,
      col2: [pageLabel, 'Gap extract'].filter(Boolean).join(' · '),
      href: page,
      searchText: [id, label, unit, page, pageLabel, 'gap extract'].join(' ').toLowerCase(),
    });
  }
  for (const [id, label, tableIndex, unit] of index.providerMetrics) {
    if (seenMeasures.has(id)) continue;
    seenMeasures.add(id);
    const tableTitle = index.metricTables[tableIndex] ?? '';
    measures.push({
      key: `measure:${id}`,
      label,
      col1: unit,
      col2: [tableTitle, 'Published provider table'].filter(Boolean).join(' · '),
      href: `/data/metric?metric=${encodeURIComponent(id)}`,
      searchText: [id, label, unit, tableTitle, 'published provider table'].join(' ').toLowerCase(),
    });
  }

  const datasets: SearchResult[] = index.datasets.map(
    ([sourceIndex, areaIndex, name, period, status, rows]) => {
      const source = index.sources[sourceIndex] ?? '';
      const area = index.areas[areaIndex] ?? '';
      return {
        key: `dataset:${source}:${area}:${name}:${period}`,
        label: name,
        col1: period || 'No period',
        col2: [
          source,
          area,
          STATUS_LABEL[status] ?? status,
          `${rows.toLocaleString('en-GB')} rows`,
        ]
          .filter(Boolean)
          .join(' · '),
        href: '/published',
        searchText: [source, area, name, period, status, STATUS_LABEL[status] ?? '']
          .join(' ')
          .toLowerCase(),
      };
    },
  );

  return { pages, trusts, measures, datasets };
}

function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/\s+/)
    .filter(Boolean);
}

function matches(row: SearchResult, words: string[]): boolean {
  if (words.length === 0) return true;
  const text = row.searchText.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  return words.every((word) => text.includes(word));
}

export function filterSearchGroups(
  groups: SearchResultGroups,
  query: string,
  kind: SearchKind,
): SearchResultGroups {
  const words = tokens(query);
  const pick = (rows: SearchResult[]) => rows.filter((row) => matches(row, words));
  return {
    pages: kind === 'all' || kind === 'pages' ? pick(groups.pages) : [],
    trusts: kind === 'all' || kind === 'trusts' ? pick(groups.trusts) : [],
    measures: kind === 'all' || kind === 'measures' ? pick(groups.measures) : [],
    datasets: kind === 'all' || kind === 'datasets' ? pick(groups.datasets) : [],
  };
}

function ResultTable({
  title,
  rows,
  limit,
  columns,
  caption,
}: {
  title: string;
  rows: SearchResult[];
  limit: number;
  columns: [string, string, string];
  caption: string;
}) {
  if (rows.length === 0) return null;
  const shown = rows.slice(0, limit);
  return (
    <section className="health-section" aria-label={title}>
      <div className="health-section-head">
        <h2 className="label">{title}</h2>
        <span className="fine">
          {rows.length.toLocaleString('en-GB')} {rows.length === 1 ? 'match' : 'matches'}
          {rows.length > shown.length
            ? ` · showing first ${shown.length.toLocaleString('en-GB')}`
            : ''}
        </span>
      </div>
      <div className="table-wrap" tabIndex={0}>
        <table className="results-table">
          <caption className="fine">{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{columns[0]}</th>
              <th scope="col">{columns[1]}</th>
              <th scope="col">{columns[2]}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.key}>
                <th scope="row">
                  <Link to={row.href}>{row.label}</Link>
                </th>
                <td className="mono">{row.col1}</td>
                <td>{row.col2}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown.length && (
        <p className="fine">
          Showing the first {shown.length.toLocaleString('en-GB')} of{' '}
          {rows.length.toLocaleString('en-GB')} matches. Add a word to narrow the list.
        </p>
      )}
    </section>
  );
}

export function SearchPage() {
  const { data: index, isPending, isError } = useQuery({
    queryKey: ['search-index'],
    queryFn: fetchSearchIndex,
    staleTime: Infinity,
    retry: false,
  });
  const [text, setText] = useState('');
  const query = useDebouncedValue(text, 150);
  const [kind, setKind] = useState<SearchKind>('all');

  const allGroups = useMemo(() => (index ? buildSearchGroups(index) : null), [index]);
  const groups = useMemo(
    () => (allGroups ? filterSearchGroups(allGroups, query, kind) : null),
    [allGroups, query, kind],
  );

  const total = groups
    ? groups.pages.length + groups.trusts.length + groups.measures.length + groups.datasets.length
    : 0;
  const trimmed = query.trim();
  const limit = trimmed ? 50 : 10;

  return (
    <div className="container page health-page search-page">
      <header className="page-head">
        <p className="eyebrow">Search everything</p>
        <h1 className="display">Search the atlas.</h1>
        <p className="lede health-intro">
          Find a page, a trust, a measure or a published dataset in one place. Results link to
          the page that holds the figures, period, source and caveat. This search does not look
          for value figures.
        </p>
      </header>

      <div className="health-controls" role="search" aria-label="Search the atlas">
        <div className="health-control health-search">
          <label htmlFor="atlas-search">Search pages, trusts, measures or datasets</label>
          <input
            id="atlas-search"
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="For example: Northampton, A&E waits, waiting list"
            autoComplete="off"
          />
        </div>
        <div className="health-control">
          <label htmlFor="atlas-search-kind">Type</label>
          <select
            id="atlas-search-kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as SearchKind)}
          >
            {(Object.keys(KIND_LABEL) as SearchKind[]).map((option) => (
              <option key={option} value={option}>
                {KIND_LABEL[option]}
              </option>
            ))}
          </select>
        </div>
        {index && allGroups && (
          <p className="health-count" role="status" aria-live="polite">
            {trimmed
              ? `${total.toLocaleString('en-GB')} ${total === 1 ? 'match' : 'matches'}`
              : `${allGroups.pages.length} pages · ${index.counts.trusts} trusts · ${allGroups.measures.length.toLocaleString('en-GB')} measures · ${index.counts.datasets.toLocaleString('en-GB')} datasets`}
          </p>
        )}
      </div>

      {isPending && <p className="lede">Loading the search index…</p>}

      {isError && (
        <section className="health-section" role="alert">
          <h2 className="label">The search index is not available.</h2>
          <p className="fine">
            The static build may be missing the search file. You can still use the{' '}
            <Link to="/sitemap">sitemap</Link> or the{' '}
            <Link to="/published">published data catalogue</Link>.
          </p>
        </section>
      )}

      {index && groups && (
        <>
          <p className="fine">
            {trimmed
              ? `Matches for “${trimmed}”. Names and labels only; open a result to see its figures and sources.`
              : 'Type a name or word to narrow the list. Names and labels only; open a result to see its figures and sources.'}
          </p>

          {trimmed && total === 0 ? (
            <p className="lede" role="status">
              No page, trust, measure or dataset matches “{trimmed}”. Check the spelling or try a
              shorter word.
            </p>
          ) : (
            <>
              <ResultTable
                title="Pages"
                rows={groups.pages}
                limit={limit}
                columns={['Page', 'Address', 'Menu group']}
                caption="Atlas pages whose title or address matches the search."
              />
              <ResultTable
                title="Trusts"
                rows={groups.trusts}
                limit={limit}
                columns={['Trust', 'Code', 'Region, ICB and type']}
                caption="NHS trusts whose name, code, region, ICB or type matches the search."
              />
              <ResultTable
                title="Measures"
                rows={groups.measures}
                limit={limit}
                columns={['Measure', 'Unit', 'Where it sits']}
                caption="Curated measures, NHS England measures and published provider-table metrics. The result links to the page that holds their values."
              />
              <ResultTable
                title="Datasets"
                rows={groups.datasets}
                limit={limit}
                columns={['Dataset', 'Period', 'Source, area and status']}
                caption="Datasets in the published nhs-public-data release. Links open the published catalogue, where rows, source links and caveats sit."
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
