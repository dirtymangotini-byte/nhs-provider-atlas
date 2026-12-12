import type {
  Coverage,
  Districts,
  Filters,
  Glance,
  Meta,
  Provider,
  ProviderDetail,
  ProviderPage,
  ProviderQuery,
  SiteIndex,
  SystemDetail,
  TrustDetail,
  TrustMeasure,
} from './types';
import { pageProviders } from '../lib/filters';

/**
 * Live mode: VITE_API_URL, or localhost:8000 during `npm run dev`.
 * Static mode: a production build with no VITE_API_URL reads /data/*.json.
 */
const configured = import.meta.env.VITE_API_URL as string | undefined;
const devDefault = import.meta.env.DEV ? 'http://127.0.0.1:8000' : '';
export const API_URL = (configured ?? devDefault).replace(/\/$/, '');
export const mode: 'live' | 'static' = API_URL ? 'live' : 'static';

const DATA_BASE = `${import.meta.env.BASE_URL}data/`;

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Request failed (${response.status}) for ${url}`);
  }
  return (await response.json()) as T;
}

function toSearch(query: ProviderQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  return params.toString();
}

let staticDetails: Promise<ProviderDetail[]> | null = null;

function loadStaticDetails(): Promise<ProviderDetail[]> {
  staticDetails ??= getJson<ProviderDetail[]>(`${DATA_BASE}providers.json`);
  return staticDetails;
}

export async function fetchProviders(query: ProviderQuery): Promise<ProviderPage> {
  if (mode === 'live') {
    return getJson<ProviderPage>(`${API_URL}/providers?${toSearch(query)}`);
  }
  const details = await loadStaticDetails();
  return pageProviders(
    details.map((detail) => detail.provider),
    query,
  );
}

export async function fetchProvider(id: number): Promise<ProviderDetail> {
  if (mode === 'live') {
    return getJson<ProviderDetail>(`${API_URL}/providers/${id}`);
  }
  const details = await loadStaticDetails();
  const found = details.find((detail) => detail.provider.id === id);
  if (!found) {
    const error = new Error('Provider not found');
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
  return found;
}

export async function fetchCoverage(): Promise<Coverage> {
  if (mode === 'live') return getJson<Coverage>(`${API_URL}/coverage`);
  return getJson<Coverage>(`${DATA_BASE}coverage.json`);
}

export async function fetchFilters(): Promise<Filters> {
  if (mode === 'live') return getJson<Filters>(`${API_URL}/filters`);
  return getJson<Filters>(`${DATA_BASE}filters.json`);
}

export async function fetchGlance(): Promise<Glance> {
  if (mode === 'live') return getJson<Glance>(`${API_URL}/at-a-glance`);
  return getJson<Glance>(`${DATA_BASE}at-a-glance.json`);
}

export async function fetchMeta(): Promise<Meta | null> {
  if (mode === 'live') return null;
  return getJson<Meta>(`${DATA_BASE}meta.json`);
}

export function mapQuery(bbox: string): ProviderQuery {
  return { bbox, limit: 500, status: 'open' };
}

/* ---------- Static files for the trust, standard and download pages ---------- */

const PUBLIC_BASE = `${import.meta.env.BASE_URL}data/`;

export function publicDataUrl(path: string): string {
  return `${PUBLIC_BASE}${path}`;
}

export async function fetchSiteIndex(): Promise<SiteIndex> {
  return getJson<SiteIndex>(`${PUBLIC_BASE}index.json`);
}

export async function fetchSystem(code: string): Promise<SystemDetail> {
  return getJson<SystemDetail>(`${PUBLIC_BASE}systems/${encodeURIComponent(code)}.json`);
}

export async function fetchTrust(code: string): Promise<TrustDetail> {
  return getJson<TrustDetail>(`${PUBLIC_BASE}trusts/${encodeURIComponent(code)}.json`);
}

export async function fetchDistricts(): Promise<Districts> {
  return getJson<Districts>(`${PUBLIC_BASE}districts.json`);
}

export type {
  Coverage,
  Filters,
  Glance,
  Provider,
  ProviderDetail,
  ProviderPage,
  ProviderQuery,
  SiteIndex,
  SystemDetail,
  TrustDetail,
  TrustMeasure,
  Districts,
};
