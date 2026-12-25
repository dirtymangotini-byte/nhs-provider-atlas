import { APP_VERSION } from '../lib/version';
import type { NhseStatistics } from './nhse-types';
import type {
  NhsPublicFingertips,
  NhsPublicNhsbsa,
  NhsPublicNhsEngland,
  NhsPublicNhsDigital,
  NhsPublicOns,
  NhsPublicOverview,
  NhsPublicProviderExtract,
  NhsPublicTableDetail,
  NhsPublicUkhsa,
} from './nhs-public-types';
import type { BulkInsights, BulkSummary } from './bulk-types';
import type {
  DataDoorAlias,
  DataDoorCatalog,
  DataDoorLocations,
  DataDoorMetricFile,
  DataDoorProfile,
  DataDoorProviderCatalog,
  DataDoorSearchRow,
  DataDoorSparseMetric,
  DataDoorSparseMetricShard,
  DataDoorTrustDirectory,
} from './data-door-types';
import type { CorridorCare, DischargeFlow, Standards2027 } from './programme-types';
import type {
  CancerStandards,
  DiagnosticsTests,
  HandoverDelays,
  WinterWeek,
} from './programme2-types';
import type {
  Estate,
  FinanceAccounts,
  SegmentChanges,
  Staff,
} from './programme3-types';
import type {
  BriefingsPayload,
  CapacityPayload,
  CareHomeBedsPayload,
  CareHomeStaffingPayload,
  Catchments,
  ChppdPayload,
  ChoicesPayload,
  CouplingPayload,
  CouplingSummary,
  Coverage,
  DiagnosisPayload,
  DirectoryFile,
  DirectoryIndex,
  Districts,
  DsptPayload,
  EscalationPayload,
  EscalationSummary,
  ExceptionSummary,
  ExceptionTrustDetail,
  ExceptionsPayload,
  Filters,
  FinancePayload,
  GapFreshnessPayload,
  Glance,
  GpListSizesPayload,
  ManifestPayload,
  Meta,
  MsoaImdPayload,
  NoFIndex,
  NoFPublishedIndex,
  NoFPublishedProvider,
  NoFPublishedRankings,
  NoFPublishedVerification,
  NoFTrust,
  PopulationFlow,
  Provider,
  ProviderDetail,
  ProviderPage,
  ProviderQuery,
  Rating,
  RttPayload,
  ScopeSearchRow,
  SearchIndex,
  SignalIndex,
  SiteIndex,
  SiteOutcomesPayload,
  Sources,
  SystemDetail,
  TrustDetail,
  TrustMeasure,
  TrustSignals,
  WorkforcePayload,
} from './types';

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

const DIRECTORY_BASE = `${DATA_BASE}directory/`;
let directoryIndexPromise: Promise<DirectoryIndex> | null = null;
const regionCache = new Map<string, Promise<ProviderDetail[]>>();
const loadedProviders = new Map<number, ProviderDetail>();

/** The small index behind the full directory: totals, regions and files. */
export function fetchDirectoryIndex(): Promise<DirectoryIndex> {
  directoryIndexPromise ??= getJson<DirectoryIndex>(`${DIRECTORY_BASE}index.json`);
  return directoryIndexPromise;
}

function parseDirectoryFile(file: DirectoryFile): ProviderDetail[] {
  const position = new Map(file.fields.map((field, index) => [field, index]));
  const cell = (row: (string | number | null | unknown)[], field: string) =>
    row[position.get(field) ?? -1];
  const details = file.rows.map((row) => {
    const id = Number(cell(row, 'id'));
    const provider = {
      id,
      ods_code: (cell(row, 'ods_code') as string | null) ?? null,
      cqc_location_id: (cell(row, 'cqc_location_id') as string | null) ?? null,
      name: String(cell(row, 'name') ?? ''),
      type: String(cell(row, 'type') ?? ''),
      sector: String(cell(row, 'sector') ?? ''),
      record_kind: (String(cell(row, 'record_kind') ?? 'organisation') as Provider['record_kind']),
      address1: (cell(row, 'address1') as string | null) ?? null,
      address2: (cell(row, 'address2') as string | null) ?? null,
      address3: (cell(row, 'address3') as string | null) ?? null,
      town: (cell(row, 'town') as string | null) ?? null,
      postcode: (cell(row, 'postcode') as string | null) ?? null,
      lat: cell(row, 'lat') === null ? null : Number(cell(row, 'lat')),
      lon: cell(row, 'lon') === null ? null : Number(cell(row, 'lon')),
      region: (cell(row, 'region') as string | null) ?? null,
      status: String(cell(row, 'status') ?? 'active'),
      sources: String(cell(row, 'sources') ?? '').split(',').filter(Boolean),
      rating: (cell(row, 'rating') as string | null) ?? null,
      msoa: (cell(row, 'msoa') as string | null) ?? null,
      imd_score: cell(row, 'imd_score') === null || cell(row, 'imd_score') === undefined
        ? null
        : Number(cell(row, 'imd_score')),
      imd_rank: cell(row, 'imd_rank') === null || cell(row, 'imd_rank') === undefined
        ? null
        : Number(cell(row, 'imd_rank')),
      imd_decile: cell(row, 'imd_decile') === null || cell(row, 'imd_decile') === undefined
        ? null
        : Number(cell(row, 'imd_decile')),
    } as Provider;
    const raw = cell(row, 'rating_detail');
    const rating = raw
      ? ({
          ...(raw as Omit<Rating, 'cqc_location_id'>),
          cqc_location_id: provider.cqc_location_id,
        } as Rating)
      : null;
    const detail = { provider, rating };
    loadedProviders.set(id, detail);
    return detail;
  });
  return details;
}

async function loadDirectoryType(path: string): Promise<ProviderDetail[]> {
  const file = await getJson<DirectoryFile>(`${DATA_BASE}${path}`);
  return parseDirectoryFile(file);
}

/** Load one region: its provider type files, in parallel. */
export function loadDirectoryRegion(slug: string): Promise<ProviderDetail[]> {
  const cached = regionCache.get(slug);
  if (cached) return cached;
  const promise = (async () => {
    const index = await fetchDirectoryIndex();
    const region = index.regions.find((item) => item.slug === slug);
    if (!region) throw new Error('Region not found');
    const files = await Promise.all(region.files.map((file) => loadDirectoryType(file.path)));
    return files.flat();
  })();
  regionCache.set(slug, promise);
  return promise;
}

export async function fetchProviders(query: ProviderQuery): Promise<ProviderPage> {
  if (mode === 'live') {
    return getJson<ProviderPage>(`${API_URL}/providers?${toSearch(query)}`);
  }
  throw new Error('The static build loads one region at a time. Choose a region.');
}

export async function fetchProvider(id: number): Promise<ProviderDetail> {
  if (mode === 'live') {
    return getJson<ProviderDetail>(`${API_URL}/providers/${id}`);
  }
  const already = loadedProviders.get(id);
  if (already) return already;
  const bucket = String(id % 256).padStart(3, '0');
  const lookup = await getJson<Record<string, [string, string]>>(
    `${DIRECTORY_BASE}lookup/${bucket}.json`,
  );
  const found = lookup[String(id)];
  if (!found) {
    const error = new Error('Provider not found');
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
  const [region, type] = found;
  await loadDirectoryType(`directory/${region}/${type}.json`);
  const detail = loadedProviders.get(id);
  if (!detail) {
    const error = new Error('Provider not found');
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
  return detail;
}

const searchCache = new Map<string, Promise<ScopeSearchRow[]>>();

/** One small file per first letter. Only a search loads one. */
export function fetchProviderSearch(bucket: string): Promise<ScopeSearchRow[]> {
  const cached = searchCache.get(bucket);
  if (cached) return cached;
  const promise = getJson<{ rows: ScopeSearchRow[] }>(`${DATA_BASE}search/${bucket}.json`).then(
    (payload) => payload.rows,
  );
  searchCache.set(bucket, promise);
  return promise;
}

/* ---------- Upgrade Data door files (all providers, metrics across providers) ---------- */

const DATA_DOOR_BASE = `${DATA_BASE}data-door/`;
const BULK_BASE = `${DATA_BASE}bulk/`;
const profileCache = new Map<string, Promise<Record<string, DataDoorProfile>>>();

/** Shard number for a provider key. Must match scripts/export_data_door.py. */
export function dataDoorBucket(key: string): string {
  let total = 0;
  for (let index = 0; index < key.length; index += 1) {
    total += key.charCodeAt(index) * (index + 1);
  }
  return String(total % 64).padStart(2, '0');
}

export function fetchDataDoorCatalog(): Promise<DataDoorCatalog> {
  return getJson<DataDoorCatalog>(`${DATA_DOOR_BASE}catalog.json`);
}

let dataDoorIndexPromise: Promise<DataDoorSearchRow[]> | null = null;

export function fetchDataDoorProvidersIndex(): Promise<DataDoorSearchRow[]> {
  dataDoorIndexPromise ??= getJson<DataDoorSearchRow[]>(`${DATA_DOOR_BASE}providers-index.json`);
  return dataDoorIndexPromise;
}

let dataDoorAliasesPromise: Promise<Record<string, DataDoorAlias>> | null = null;

export function fetchDataDoorAliases(): Promise<Record<string, DataDoorAlias>> {
  dataDoorAliasesPromise ??= getJson<Record<string, DataDoorAlias>>(
    `${DATA_DOOR_BASE}aliases.json`,
  );
  return dataDoorAliasesPromise;
}

export function fetchDataDoorProfile(key: string): Promise<DataDoorProfile | null> {
  const bucket = dataDoorBucket(key);
  let promise = profileCache.get(bucket);
  if (!promise) {
    promise = getJson<Record<string, DataDoorProfile>>(`${DATA_DOOR_BASE}providers/${bucket}.json`);
    profileCache.set(bucket, promise);
  }
  return promise.then((payload) => payload[key] ?? null);
}

export function fetchDataDoorMetric(file: string): Promise<DataDoorMetricFile> {
  return getJson<DataDoorMetricFile>(`${DATA_DOOR_BASE}metrics/${encodeURIComponent(file)}.json`);
}

/** Provider-table metric catalogue (the 30 nhs-public tables). Returns null in older builds. */
export async function fetchDataDoorProviderCatalog(): Promise<DataDoorProviderCatalog | null> {
  try {
    return await getJson<DataDoorProviderCatalog>(`${DATA_DOOR_BASE}provider-catalog.json`);
  } catch {
    return null;
  }
}

let dataDoorTrustsPromise: Promise<DataDoorTrustDirectory | null> | null = null;

/** Trust directory with ICB membership and coordinates, used by provider-table metrics. */
export function fetchDataDoorTrusts(): Promise<DataDoorTrustDirectory | null> {
  dataDoorTrustsPromise ??= getJson<DataDoorTrustDirectory>(`${DATA_DOOR_BASE}trusts.json`).catch(
    () => null,
  );
  return dataDoorTrustsPromise;
}

let dataDoorLocationsPromise: Promise<DataDoorLocations> | null = null;

/** Provider coords, ICB membership and region for curated metrics. */
export function fetchDataDoorLocations(): Promise<DataDoorLocations> {
  dataDoorLocationsPromise ??= getJson<DataDoorLocations>(`${DATA_DOOR_BASE}locations.json`).catch(
    () => ({}),
  );
  return dataDoorLocationsPromise;
}

const providerShardCache = new Map<string, Promise<DataDoorSparseMetricShard>>();

/** Fetch one small shard of provider-table metric values and return just the selected metric. */
export async function fetchDataDoorProviderMetric(
  shard: string,
  metricId: string,
): Promise<DataDoorSparseMetric | null> {
  let promise = providerShardCache.get(shard);
  if (!promise) {
    promise = getJson<DataDoorSparseMetricShard>(
      `${DATA_DOOR_BASE}provider-metrics/${encodeURIComponent(shard)}.json`,
    );
    providerShardCache.set(shard, promise);
  }
  const payload = await promise;
  return payload[metricId] ?? null;
}

/** Summary of the newer nhs-public-data snapshot, what came in and what was left out. */
export function fetchBulkSummary(): Promise<BulkSummary> {
  return getJson<BulkSummary>(`${BULK_BASE}summary.json`);
}

/** Time-series, comparison and flow descriptors for the newer bulk provider metrics. */
export function fetchBulkInsights(): Promise<BulkInsights> {
  return getJson<BulkInsights>(`${BULK_BASE}insights.json`);
}

let parentsPromise: Promise<Record<string, [string, string]>> | null = null;

/** Provider id -> [parent NHS trust code, ICB code], where ODS gives them. */
export function fetchParents(): Promise<Record<string, [string, string]>> {
  parentsPromise ??= getJson<Record<string, [string, string]>>(`${DIRECTORY_BASE}parents.json`);
  return parentsPromise;
}

export async function fetchCoverage(): Promise<Coverage> {
  if (mode === 'live') {
    try {
      return await getJson<Coverage>(`${API_URL}/coverage`);
    } catch {
      // The dev server can run the static build without the Python API.
      return getJson<Coverage>(`${DATA_BASE}coverage.json`);
    }
  }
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

export async function fetchPopulationFlow(): Promise<PopulationFlow> {
  return getJson<PopulationFlow>(`${PUBLIC_BASE}population-flow.json`);
}

export async function fetchNoFIndex(): Promise<NoFIndex> {
  return getJson<NoFIndex>(`${PUBLIC_BASE}nof.json`);
}

export async function fetchTrustDomains(code: string): Promise<NoFTrust> {
  return getJson<NoFTrust>(`${PUBLIC_BASE}nof/${encodeURIComponent(code.toUpperCase())}.json`);
}

/** NHS England's own published NOF quarterly CSV extract (separate from the atlas NOF layer). */
export async function fetchNoFPublishedIndex(): Promise<NoFPublishedIndex> {
  return getJson<NoFPublishedIndex>(`${PUBLIC_BASE}nof-published/index.json`);
}

export async function fetchNoFPublishedRankings(): Promise<NoFPublishedRankings> {
  return getJson<NoFPublishedRankings>(`${PUBLIC_BASE}nof-published/rankings.json`);
}

export async function fetchNoFPublishedProvider(code: string): Promise<NoFPublishedProvider> {
  return getJson<NoFPublishedProvider>(
    `${PUBLIC_BASE}nof-published/providers/${encodeURIComponent(code.toUpperCase())}.json`,
  );
}

export async function fetchNoFPublishedVerification(): Promise<NoFPublishedVerification> {
  return getJson<NoFPublishedVerification>(`${PUBLIC_BASE}nof-published/verification.json`);
}

export async function fetchFinance(): Promise<FinancePayload> {
  return getJson<FinancePayload>(`${PUBLIC_BASE}finance.json`);
}

export async function fetchWorkforce(): Promise<WorkforcePayload> {
  return getJson<WorkforcePayload>(`${PUBLIC_BASE}workforce.json`);
}

export async function fetchSignalIndex(): Promise<SignalIndex> {
  return getJson<SignalIndex>(`${PUBLIC_BASE}signals/index.json`);
}

export async function fetchTrustSignals(code: string): Promise<TrustSignals> {
  return getJson<TrustSignals>(`${PUBLIC_BASE}signals/${encodeURIComponent(code.toUpperCase())}.json`);
}

export async function fetchDistricts(): Promise<Districts> {
  return getJson<Districts>(`${PUBLIC_BASE}districts.json`);
}

export async function fetchManifest(): Promise<ManifestPayload> {
  return getJson<ManifestPayload>(`${PUBLIC_BASE}manifest.json?v=${APP_VERSION}`);
}

export async function fetchBriefings(): Promise<BriefingsPayload> {
  return getJson<BriefingsPayload>(`${PUBLIC_BASE}briefings.json?v=${APP_VERSION}`);
}

export async function fetchChoices(): Promise<ChoicesPayload> {
  return getJson<ChoicesPayload>(`${PUBLIC_BASE}choices.json?v=${APP_VERSION}`);
}

export async function fetchSources(): Promise<Sources> {
  return getJson<Sources>(`${PUBLIC_BASE}sources.json`);
}

export async function fetchNhseStatistics(): Promise<NhseStatistics> {
  return getJson<NhseStatistics>(`${PUBLIC_BASE}nhse-statistics.json?v=${APP_VERSION}`);
}

export async function fetchNhsPublicOverview(): Promise<NhsPublicOverview> {
  return getJson<NhsPublicOverview>(`${PUBLIC_BASE}nhs-public/overview.json?v=${APP_VERSION}`);
}

export async function fetchNhsPublicProvider(code: string): Promise<NhsPublicProviderExtract> {
  return getJson<NhsPublicProviderExtract>(
    `${PUBLIC_BASE}nhs-public/providers/${encodeURIComponent(code.toUpperCase())}.json`,
  );
}

export async function fetchNhsPublicTable(key: string): Promise<NhsPublicTableDetail> {
  return getJson<NhsPublicTableDetail>(
    `${PUBLIC_BASE}nhs-public/tables/${encodeURIComponent(key)}.json`,
  );
}

export async function fetchNhsPublicUkhsa(): Promise<NhsPublicUkhsa> {
  return getJson<NhsPublicUkhsa>(`${PUBLIC_BASE}nhs-public/ukhsa.json?v=${APP_VERSION}`);
}

export async function fetchNhsPublicFingertips(): Promise<NhsPublicFingertips> {
  return getJson<NhsPublicFingertips>(`${PUBLIC_BASE}nhs-public/fingertips.json?v=${APP_VERSION}`);
}

export async function fetchNhsPublicOns(): Promise<NhsPublicOns> {
  return getJson<NhsPublicOns>(`${PUBLIC_BASE}nhs-public/ons.json?v=${APP_VERSION}`);
}

export async function fetchNhsPublicNhsbsa(): Promise<NhsPublicNhsbsa> {
  return getJson<NhsPublicNhsbsa>(`${PUBLIC_BASE}nhs-public/nhsbsa.json?v=${APP_VERSION}`);
}

export async function fetchNhsPublicNhsEngland(): Promise<NhsPublicNhsEngland> {
  return getJson<NhsPublicNhsEngland>(`${PUBLIC_BASE}nhs-public/nhs-england.json?v=${APP_VERSION}`);
}

export async function fetchNhsPublicNhsDigital(): Promise<NhsPublicNhsDigital> {
  return getJson<NhsPublicNhsDigital>(`${PUBLIC_BASE}nhs-public/nhs-digital.json?v=${APP_VERSION}`);
}

/** Compact index for #/search. Loaded only when the search page opens. */
export async function fetchSearchIndex(): Promise<SearchIndex> {
  return getJson<SearchIndex>(`${PUBLIC_BASE}search-index.json`);
}

export async function fetchCatchments(): Promise<Catchments> {
  return getJson<Catchments>(`${PUBLIC_BASE}catchments.json`);
}

export async function fetchCapacity(): Promise<CapacityPayload> {
  return getJson<CapacityPayload>(`${PUBLIC_BASE}capacity.json`);
}

export async function fetchSiteOutcomes(): Promise<SiteOutcomesPayload> {
  return getJson<SiteOutcomesPayload>(`${PUBLIC_BASE}site-outcomes.json?v=${APP_VERSION}`);
}

export async function fetchRttWaits(): Promise<RttPayload> {
  return getJson<RttPayload>(`${PUBLIC_BASE}rtt.json?v=${APP_VERSION}`);
}

export async function fetchGpListSizes(): Promise<GpListSizesPayload> {
  return getJson<GpListSizesPayload>(`${PUBLIC_BASE}gp-list-sizes.json?v=${APP_VERSION}`);
}

export async function fetchChppd(): Promise<ChppdPayload> {
  return getJson<ChppdPayload>(`${PUBLIC_BASE}chppd.json?v=${APP_VERSION}`);
}

export async function fetchCareHomeStaffing(): Promise<CareHomeStaffingPayload> {
  return getJson<CareHomeStaffingPayload>(`${PUBLIC_BASE}care-home-staffing.json?v=${APP_VERSION}`);
}

export async function fetchCareHomeBeds(): Promise<CareHomeBedsPayload> {
  return getJson<CareHomeBedsPayload>(`${PUBLIC_BASE}care-home-beds.json?v=${APP_VERSION}`);
}

export async function fetchDspt(): Promise<DsptPayload> {
  return getJson<DsptPayload>(`${PUBLIC_BASE}dspt.json?v=${APP_VERSION}`);
}

export async function fetchMsoaImd(): Promise<MsoaImdPayload> {
  return getJson<MsoaImdPayload>(`${PUBLIC_BASE}msoa-imd.json?v=${APP_VERSION}`);
}

export async function fetchGapFreshness(): Promise<GapFreshnessPayload> {
  return getJson<GapFreshnessPayload>(`${PUBLIC_BASE}gap-freshness.json?v=${APP_VERSION}`);
}

export async function fetchStandards2027(): Promise<Standards2027> {
  return getJson<Standards2027>(`${PUBLIC_BASE}standards-2027.json?v=${APP_VERSION}`);
}

export async function fetchCorridorCare(): Promise<CorridorCare> {
  return getJson<CorridorCare>(`${PUBLIC_BASE}corridor-care.json?v=${APP_VERSION}`);
}

export async function fetchDischargeFlow(): Promise<DischargeFlow> {
  return getJson<DischargeFlow>(`${PUBLIC_BASE}discharge-flow.json?v=${APP_VERSION}`);
}

export async function fetchWinterWeek(): Promise<WinterWeek> {
  return getJson<WinterWeek>(`${PUBLIC_BASE}winter-week.json?v=${APP_VERSION}`);
}

export async function fetchDiagnosticsTests(): Promise<DiagnosticsTests> {
  return getJson<DiagnosticsTests>(`${PUBLIC_BASE}diagnostics-tests.json?v=${APP_VERSION}`);
}

export async function fetchCancerStandards(): Promise<CancerStandards> {
  return getJson<CancerStandards>(`${PUBLIC_BASE}cancer-standards.json?v=${APP_VERSION}`);
}

export async function fetchHandoverDelays(): Promise<HandoverDelays> {
  return getJson<HandoverDelays>(`${PUBLIC_BASE}handover-delays.json?v=${APP_VERSION}`);
}

export async function fetchSegmentChanges(): Promise<SegmentChanges> {
  return getJson<SegmentChanges>(`${PUBLIC_BASE}segment-changes.json?v=${APP_VERSION}`);
}

export async function fetchStaff(): Promise<Staff> {
  return getJson<Staff>(`${PUBLIC_BASE}staff.json?v=${APP_VERSION}`);
}

export async function fetchFinanceAccounts(): Promise<FinanceAccounts> {
  return getJson<FinanceAccounts>(`${PUBLIC_BASE}finance-accounts.json?v=${APP_VERSION}`);
}

export async function fetchEstate(): Promise<Estate> {
  return getJson<Estate>(`${PUBLIC_BASE}estate.json?v=${APP_VERSION}`);
}

export async function fetchExceptions(): Promise<ExceptionsPayload> {
  return getJson<ExceptionsPayload>(`${PUBLIC_BASE}exceptions.json`);
}

export async function fetchExceptionSummary(): Promise<ExceptionSummary> {
  return getJson<ExceptionSummary>(`${PUBLIC_BASE}exceptions-summary.json`);
}

export async function fetchExceptionTrust(code: string): Promise<ExceptionTrustDetail> {
  return getJson<ExceptionTrustDetail>(
    `${PUBLIC_BASE}exceptions/trusts/${encodeURIComponent(code.toUpperCase())}.json`,
  );
}

export async function fetchDiagnosis(): Promise<DiagnosisPayload> {
  return getJson<DiagnosisPayload>(`${PUBLIC_BASE}diagnosis.json`);
}

export async function fetchCoupling(): Promise<CouplingPayload> {
  return getJson<CouplingPayload>(`${PUBLIC_BASE}coupling.json`);
}

export async function fetchCouplingSummary(): Promise<CouplingSummary> {
  return getJson<CouplingSummary>(`${PUBLIC_BASE}coupling-summary.json`);
}

export async function fetchEscalation(): Promise<EscalationPayload> {
  return getJson<EscalationPayload>(`${PUBLIC_BASE}escalation.json`);
}

export async function fetchEscalationSummary(): Promise<EscalationSummary> {
  return getJson<EscalationSummary>(`${PUBLIC_BASE}escalation-summary.json`);
}

export type {
  BriefingsPayload,
  Catchments,
  ChoicesPayload,
  CouplingPayload,
  CouplingSummary,
  Coverage,
  DiagnosisPayload,
  EscalationPayload,
  EscalationSummary,
  ExceptionSummary,
  ExceptionTrustDetail,
  ExceptionsPayload,
  Filters,
  FinancePayload,
  Glance,
  Provider,
  ProviderDetail,
  ProviderPage,
  NoFIndex,
  NoFTrust,
  ProviderQuery,
  SignalIndex,
  SiteIndex,
  SystemDetail,
  TrustDetail,
  TrustMeasure,
  TrustSignals,
  WorkforcePayload,
  Districts,
  Sources,
  SearchIndex,
};
