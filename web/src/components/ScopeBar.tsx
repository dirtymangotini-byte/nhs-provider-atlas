import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  fetchDirectoryIndex,
  fetchParents,
  fetchProvider,
  fetchProviderSearch,
  fetchSiteIndex,
} from '../api/client';
import type { ScopeSearchRow } from '../api/types';
import { useDebouncedValue } from '../lib/useDebounced';
import {
  REGIONS,
  readScope,
  resolveRegion,
  scopeSearch,
  searchBucket,
  withScope,
} from '../lib/scope';
import { useSearchParams } from 'react-router-dom';
import './ScopeBar.css';

type Crumb = { label: string; path: string; kind: 'national' | 'region' | 'icb' | 'trust' | 'provider' };

type SearchHit = {
  key: string;
  label: string;
  sub: string;
  kind: 'provider' | 'trust' | 'icb' | 'region';
  code: string;
};

function normalise(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const ENGLAND_ONLY_PATHS = [
  '/corridor-care',
  '/discharge-flow',
  '/winter-week',
  '/diagnostics-tests',
  '/cancer-standards',
  '/handover-delays',
  '/segment-changes',
  '/staff',
  '/workforce',
  '/finance',
  '/estate',
  '/standards-2027',
  '/published',
];

function isEnglandOnly(pathname: string): boolean {
  return ENGLAND_ONLY_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

export function ScopeBar() {
  const [params] = useSearchParams();
  const scope = readScope(params);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const query = useDebouncedValue(text, 180);
  const [open, setOpen] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [scopeQuery, setScopeQuery] = useState('');
  const box = useRef<HTMLDivElement | null>(null);
  const scopeBox = useRef<HTMLDivElement | null>(null);
  const scopeInput = useRef<HTMLInputElement | null>(null);

  const { data: index } = useQuery({
    queryKey: ['site-index'],
    queryFn: fetchSiteIndex,
    staleTime: Infinity,
  });
  const { data: directory } = useQuery({
    queryKey: ['directory-index'],
    queryFn: fetchDirectoryIndex,
    staleTime: Infinity,
  });
  const providerId = scope.kind === 'provider' ? Number(scope.code) : null;
  const { data: providerDetail } = useQuery({
    queryKey: ['provider', providerId],
    queryFn: () => fetchProvider(providerId as number),
    enabled: providerId !== null && Number.isFinite(providerId),
    retry: false,
    staleTime: Infinity,
  });
  const { data: parents } = useQuery({
    queryKey: ['provider-parents'],
    queryFn: fetchParents,
    enabled: scope.kind === 'provider',
    staleTime: Infinity,
  });

  const parent =
    scope.kind === 'provider' && providerId !== null ? parents?.[String(providerId)] : null;
  const trustCode =
    scope.kind === 'trust' ? scope.code : (parent?.[0] ?? null);
  const trust = index?.trusts.find((item) => item.code === trustCode) ?? null;
  const icbCode =
    scope.kind === 'icb' ? scope.code : (trust?.icb ?? parent?.[1] ?? null);
  const icb = index?.systems?.icbs.find((item) => item.code === icbCode) ?? null;
  const region =
    scope.kind === 'region'
      ? resolveRegion(scope.code)
      : resolveRegion(icb?.region ?? trust?.region ?? providerDetail?.provider.region ?? null);

  const crumbs = useMemo<Crumb[]>(() => {
    const items: Crumb[] = [
      { label: 'England', path: `/${scope.kind === 'national' ? '' : ''}`, kind: 'national' },
    ];
    if (region) {
      items.push({
        label: region.name,
        path: `/systems?${scopeSearch({ kind: 'region', code: region.code, month: scope.month })}`,
        kind: 'region',
      });
    }
    if (icb) {
      items.push({
        label: icb.name.replace(/^NHS /, ''),
        path: `/systems?${scopeSearch({ kind: 'icb', code: icb.code, month: scope.month })}`,
        kind: 'icb',
      });
    }
    if (trust) {
      items.push({
        label: trust.name,
        path: `/trusts?${scopeSearch({ kind: 'trust', code: trust.code, month: scope.month })}`,
        kind: 'trust',
      });
    }
    if (scope.kind === 'provider') {
      items.push({
        label: providerDetail?.provider.name ?? `Provider ${scope.code}`,
        path: `/providers?${scopeSearch({ kind: 'provider', code: scope.code, month: scope.month })}`,
        kind: 'provider',
      });
    }
    return items;
  }, [viewKey(scope.kind, scope.code), region, icb, trust, providerDetail, scope.month]);

  const currentValue =
    scope.kind === 'national'
      ? 'national'
      : `${scope.kind}:${scope.kind === 'region' ? (region?.code ?? scope.code) : scope.code}`;

  const nonProviderPath = pathname.startsWith('/providers') ? '/at-a-glance' : pathname;

  const switchScope = (value: string) => {
    if (value === 'national') {
      navigate(
        `${nonProviderPath}?${scopeSearch({ kind: 'national', code: null, month: scope.month })}`,
      );
      return;
    }
    const [kind, code] = value.split(':') as [Crumb['kind'], string];
    if (kind === 'provider') {
      navigate(`/providers?${scopeSearch({ kind, code, month: scope.month })}`);
      return;
    }
    navigate(`${nonProviderPath}?${scopeSearch({ kind, code, month: scope.month })}`);
  };

  const reset = () =>
    navigate(`${nonProviderPath}?${scopeSearch({ kind: 'national', code: null, month: scope.month })}`);

  const bucket = searchBucket(query);
  const { data: rows } = useQuery({
    queryKey: ['provider-search', bucket],
    queryFn: () => fetchProviderSearch(bucket as string),
    enabled: query.trim().length >= 2 && bucket !== null,
    staleTime: Infinity,
  });

  const hits = useMemo<SearchHit[]>(() => {
    const needle = normalise(query);
    if (needle.length < 2) return [];
    const found: SearchHit[] = [];
    for (const area of REGIONS) {
      if (normalise(area.name).includes(needle) || normalise(area.code).includes(needle)) {
        found.push({ key: `region-${area.code}`, label: area.name, sub: 'Region', kind: 'region', code: area.code });
      }
    }
    for (const item of index?.systems?.icbs ?? []) {
      if (normalise(item.name).includes(needle) || normalise(item.code).includes(needle)) {
        found.push({ key: `icb-${item.code}`, label: item.name, sub: 'ICB', kind: 'icb', code: item.code });
      }
    }
    for (const item of index?.trusts ?? []) {
      if (
        normalise(item.name).includes(needle) ||
        normalise(item.code).includes(needle) ||
        normalise(item.postcode ?? '').includes(needle)
      ) {
        found.push({ key: `trust-${item.code}`, label: item.name, sub: `Trust · ${item.code}`, kind: 'trust', code: item.code });
      }
    }
    for (const row of (rows ?? []) as ScopeSearchRow[]) {
      const [id, name, postcode, regionName, type, parent] = row;
      if (normalise(name).includes(needle) || normalise(postcode ?? '').includes(needle)) {
        found.push({
          key: `provider-${id}`,
          label: name,
          sub: [type.replace(/_/g, ' '), postcode, regionName, parent ? `Trust ${parent}` : null]
            .filter(Boolean)
            .join(' · '),
          kind: 'provider',
          code: String(id),
        });
      }
    }
    return found.slice(0, 8);
  }, [query, index, rows]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const pick = (hit: SearchHit) => {
    setOpen(false);
    setText('');
    if (hit.kind === 'provider') {
      navigate(`/providers?${scopeSearch({ kind: 'provider', code: hit.code, month: scope.month })}`);
      return;
    }
    const target = pathname.startsWith('/providers') ? '/at-a-glance' : pathname;
    navigate(`${target}?${scopeSearch({ kind: hit.kind, code: hit.code, month: scope.month })}`);
  };

  const scopeOptions = useMemo(() => {
    const options: { value: string; label: string; sub: string }[] = [
      { value: 'national', label: 'England · national', sub: 'National' },
    ];
    if (scope.kind === 'provider') {
      options.push({
        value: `provider:${scope.code}`,
        label: providerDetail?.provider.name ?? `Provider ${scope.code}`,
        sub: 'Current provider',
      });
    }
    for (const item of REGIONS) {
      options.push({ value: `region:${item.code}`, label: item.name, sub: 'Region' });
    }
    for (const item of index?.systems?.icbs ?? []) {
      options.push({ value: `icb:${item.code}`, label: item.name, sub: 'ICB' });
    }
    for (const item of index?.trusts ?? []) {
      options.push({
        value: `trust:${item.code}`,
        label: item.name,
        sub: `Trust · ${item.code}`,
      });
    }
    return options;
  }, [scope.kind, scope.code, providerDetail, index]);

  const currentScopeLabel = useMemo(() => {
    if (scope.kind === 'national') return 'England · national';
    const found = scopeOptions.find((item) => item.value === currentValue);
    return found?.label ?? `${scope.kind}: ${scope.code}`;
  }, [scope.kind, scope.code, currentValue, scopeOptions]);

  const scopeMatches = useMemo(() => {
    const needle = normalise(scopeQuery);
    if (!needle) return scopeOptions.filter((item) => item.sub === 'National' || item.sub === 'Region' || item.sub === 'ICB' || item.sub === 'Current provider');
    return scopeOptions
      .filter((item) => normalise(`${item.label} ${item.sub} ${item.value}`).includes(needle))
      .slice(0, 80);
  }, [scopeOptions, scopeQuery]);

  const pickScope = (value: string) => {
    setScopeOpen(false);
    setScopeQuery('');
    switchScope(value);
  };

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (scopeBox.current && !scopeBox.current.contains(event.target as Node)) {
        setScopeOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <div className="scope-bar" role="region" aria-label="Scope">
      <div className="scope-inner">
        <nav className="scope-crumbs" aria-label="Current scope">
          {crumbs.map((crumb, index) => (
            <span key={`${crumb.kind}-${crumb.label}`} className="scope-crumb">
              {index > 0 && <span className="scope-sep" aria-hidden="true">›</span>}
              <Link
                to={crumb.path}
                className={index === crumbs.length - 1 ? 'scope-here' : undefined}
                aria-current={index === crumbs.length - 1 ? 'page' : undefined}
              >
                {crumb.label}
              </Link>
            </span>
          ))}
          {scope.kind !== 'national' && (
            <button type="button" className="scope-reset" onClick={reset}>
              Reset
            </button>
          )}
        </nav>

        <div className="scope-tools">
          <div className="scope-search" ref={box}>
            <label className="visually-hidden" htmlFor="scope-search-input">
              Search any provider, trust, ICB or region
            </label>
            <input
              id="scope-search-input"
              type="search"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setOpen(false);
                if (event.key === 'Enter' && hits[0]) pick(hits[0]);
              }}
              placeholder="Name or postcode"
              autoComplete="off"
            />
            {open && text.trim().length >= 2 && (
              <div className="scope-results" role="listbox" aria-label="Search results">
                {hits.length === 0 ? (
                  <p className="scope-none">No match yet.</p>
                ) : (
                  hits.map((hit) => (
                    <button
                      key={hit.key}
                      type="button"
                      role="option"
                      aria-selected="false"
                      className="scope-hit"
                      onClick={() => pick(hit)}
                    >
                      <span className="scope-hit-label">{hit.label}</span>
                      <span className="scope-hit-sub">{hit.sub}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="scope-picker" ref={scopeBox}>
            <button
              type="button"
              className="scope-picker-toggle"
              aria-haspopup="listbox"
              aria-expanded={scopeOpen}
              aria-controls="scope-picker-list"
              onClick={() => {
                setScopeOpen((value) => !value);
                setScopeQuery('');
                window.setTimeout(() => scopeInput.current?.focus(), 0);
              }}
            >
              <span className="scope-picker-label">{currentScopeLabel}</span>
              <span aria-hidden="true">▾</span>
            </button>
            {scopeOpen && (
              <div className="scope-picker-panel">
                <label className="visually-hidden" htmlFor="scope-picker-search">
                  Search scope
                </label>
                <input
                  ref={scopeInput}
                  id="scope-picker-search"
                  className="scope-picker-input"
                  type="search"
                  value={scopeQuery}
                  placeholder="Type an ICB, region or trust"
                  autoComplete="off"
                  onChange={(event) => setScopeQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setScopeOpen(false);
                    if (event.key === 'Enter' && scopeMatches[0]) {
                      event.preventDefault();
                      pickScope(scopeMatches[0].value);
                    }
                  }}
                />
                <div
                  id="scope-picker-list"
                  className="scope-picker-list"
                  role="listbox"
                  aria-label="Scope options"
                >
                  {scopeMatches.length === 0 ? (
                    <p className="scope-none">No scope matches that search.</p>
                  ) : (
                    scopeMatches.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        role="option"
                        aria-selected={item.value === currentValue}
                        className={`scope-picker-option${item.value === currentValue ? ' is-current' : ''}`}
                        onClick={() => pickScope(item.value)}
                      >
                        <span className="scope-hit-label">{item.label}</span>
                        <span className="scope-hit-sub">{item.sub}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="scope-under">
        <span className="scope-hint">
          {scope.kind !== 'national' && isEnglandOnly(pathname)
            ? 'This page is England-wide. The selected scope does not filter it.'
            : scope.kind === 'national'
              ? `England · ${directory ? `${directory.total.toLocaleString('en-GB')} providers` : 'provider directory'}`
              : 'Scope is part of the address. Copy the URL to return here.'}
        </span>
        <Link className="scope-hub" to={withScope('/', { ...scope })}>
          Home
        </Link>
      </div>
    </div>
  );
}

function viewKey(kind: string, code: string | null): string {
  return `${kind}:${code ?? ''}`;
}
