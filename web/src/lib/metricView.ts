import type {
  DataDoorLocation,
  DataDoorLocations,
  DataDoorMetric,
  DataDoorMetricFile,
  DataDoorSparseMetric,
  DataDoorTrustRow,
} from '../api/data-door-types';
import { formatDoorValue } from './dataDoorV2';

export type MetricSortOption = 'value-desc' | 'value-asc' | 'name-asc' | 'type-asc';

export type MetricGeo = {
  lat: number | null;
  lon: number | null;
  icbCode: string | null;
  icbName: string | null;
  region: string | null;
  postcode?: string | null;
};

export type MetricValueRow = MetricGeo & {
  key: string;
  name: string;
  type: string;
  typeLabel: string;
  value: string | number;
  period: string;
};

export type RankedMetricRow = MetricValueRow & {
  formatted: string;
  rank: number | null;
  tied: boolean;
};

export type MetricMissingRow = {
  key: string;
  name: string;
  type?: string;
  typeLabel: string;
};

export type MetricDirection = {
  known: boolean;
  better: 'higher' | 'lower' | null;
  defaultSort: MetricSortOption;
  statement: string;
};

export const TOO_FEW_PROVIDERS = 5;

const NON_MEMBER_TYPES = new Set(['icb', 'region', 'national']);
const MAP_PALETTE = ['#dbeafe', '#93c5fd', '#60a5fa', '#2563eb', '#1e3a8a'];
const TEXT_PALETTE = [
  '#1d4ed8',
  '#0f766e',
  '#b45309',
  '#7e22ce',
  '#be123c',
  '#4d7c0f',
  '#0369a1',
  '#a21caf',
];

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

/** Published direction only. No direction is guessed from the metric label or unit. */
export function metricDirection(metric: Pick<DataDoorMetric, 'higher_is_better' | 'value_type'>): MetricDirection {
  if (metric.value_type === 'text') {
    return {
      known: false,
      better: null,
      defaultSort: 'value-asc',
      statement:
        'The source does not publish which text value is better. This list is ordered by value only, A to Z; ties share a rank.',
    };
  }
  if (metric.higher_is_better === true) {
    return {
      known: true,
      better: 'higher',
      defaultSort: 'value-desc',
      statement: 'Better means a higher value, as published. Ranked best to worst: highest value first.',
    };
  }
  if (metric.higher_is_better === false) {
    return {
      known: true,
      better: 'lower',
      defaultSort: 'value-asc',
      statement: 'Better means a lower value, as published. Ranked best to worst: lowest value first.',
    };
  }
  return {
    known: false,
    better: null,
    defaultSort: 'value-desc',
    statement:
      'The source does not publish which direction is better. This list is ordered by value only, highest value first; ties share a rank.',
  };
}

/** A sentence for the current sort. It never turns an unknown direction into a better/worse claim. */
export function directionNotice(
  metric: Pick<DataDoorMetric, 'higher_is_better' | 'value_type'>,
  sort: MetricSortOption,
): string {
  const direction = metricDirection(metric);
  if (sort === 'name-asc' || sort === 'type-asc') {
    if (!direction.known) {
      return 'The source does not publish which direction is better. Ranks are shown only when ordered by value.';
    }
    return `Better means a ${direction.better} value, as published. Ranks are shown only when ordered by value.`;
  }
  if (!direction.known) {
    if (metric.value_type === 'text') {
      return sort === 'value-asc'
        ? 'Ordered by value only, A to Z. The source does not publish which text value is better.'
        : 'Ordered by value only, Z to A. The source does not publish which text value is better.';
    }
    return sort === 'value-desc'
      ? 'Ordered by value only, highest value first. The source does not publish which direction is better.'
      : 'Ordered by value only, lowest value first. The source does not publish which direction is better.';
  }
  const wanted: MetricSortOption = direction.better === 'higher' ? 'value-desc' : 'value-asc';
  if (sort === wanted) {
    return direction.statement;
  }
  return direction.better === 'higher'
    ? 'Better means a higher value, as published. This view is ordered lowest value first, so rank 1 is the lowest value.'
    : 'Better means a lower value, as published. This view is ordered highest value first, so rank 1 is the highest value.';
}

function valueKey(metric: Pick<DataDoorMetric, 'value_type'>, value: string | number): string {
  if (metric.value_type === 'text') return String(value);
  const number = Number(value);
  return Number.isFinite(number) ? String(number) : String(value);
}

function compareValues(
  metric: Pick<DataDoorMetric, 'value_type'>,
  left: string | number,
  right: string | number,
): number {
  if (metric.value_type === 'text') {
    return String(left).localeCompare(String(right));
  }
  return Number(left) - Number(right);
}

export function rankMetricRows(
  rows: MetricValueRow[],
  metric: Pick<DataDoorMetric, 'value_type'>,
  sort: MetricSortOption,
): RankedMetricRow[] {
  const copy = [...rows];
  if (sort === 'name-asc') {
    copy.sort((left, right) => left.name.localeCompare(right.name) || left.key.localeCompare(right.key));
    return copy.map((row) => ({
      ...row,
      formatted: formatDoorValue(row.value, ''),
      rank: null,
      tied: false,
    }));
  }
  if (sort === 'type-asc') {
    copy.sort(
      (left, right) =>
        left.typeLabel.localeCompare(right.typeLabel) ||
        left.name.localeCompare(right.name) ||
        left.key.localeCompare(right.key),
    );
    return copy.map((row) => ({
      ...row,
      formatted: formatDoorValue(row.value, ''),
      rank: null,
      tied: false,
    }));
  }
  const ascending = sort === 'value-asc';
  copy.sort((left, right) => {
    const diff = compareValues(metric, left.value, right.value);
    const ordered = ascending ? diff : -diff;
    return ordered || left.name.localeCompare(right.name) || left.key.localeCompare(right.key);
  });
  const keyCounts = new Map<string, number>();
  for (const row of copy) {
    const key = valueKey(metric, row.value);
    keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
  }
  let lastKey: string | null = null;
  let lastRank = 0;
  return copy.map((row, index) => {
    const key = valueKey(metric, row.value);
    let rank: number;
    if (lastKey !== null && key === lastKey) {
      rank = lastRank;
    } else {
      rank = index + 1;
      lastRank = rank;
      lastKey = key;
    }
    return {
      ...row,
      formatted: formatDoorValue(row.value, ''),
      rank,
      tied: (keyCounts.get(key) ?? 0) > 1,
    };
  });
}

export function sortOptionForValue(
  rows: MetricValueRow[],
  metric: Pick<DataDoorMetric, 'value_type'>,
  sort: MetricSortOption,
): (MetricValueRow & { formatted: string; rank: number | null; tied: boolean })[] {
  return rankMetricRows(rows, metric, sort).map((row) => ({
    ...row,
    formatted: formatDoorValue(row.value, ''),
  }));
}

/* ---------- Provider geography and source rows ---------- */

export function locationFor(
  locations: DataDoorLocations | null | undefined,
  key: string,
): DataDoorLocation | null {
  const raw = locations?.[key];
  if (!raw) return null;
  return raw;
}

export function geoFromLocation(location: DataDoorLocation | null): MetricGeo {
  return {
    lat: finiteNumber(location?.[0]),
    lon: finiteNumber(location?.[1]),
    icbCode: location?.[2] ?? null,
    icbName: location?.[3] ?? null,
    region: location?.[4] ?? null,
  };
}

export function rowsFromLegacyMetric(
  file: DataDoorMetricFile,
  locations: DataDoorLocations | null | undefined,
): MetricValueRow[] {
  return file.has.map(([key, name, typeLabel, value, period]) => ({
    key,
    name,
    type: '',
    typeLabel,
    value,
    period,
    ...geoFromLocation(locationFor(locations, key)),
  }));
}

export function missingFromLegacyMetric(file: DataDoorMetricFile): MetricMissingRow[] {
  return file.missing.map(([key, name, typeLabel]) => ({ key, name, typeLabel }));
}

export function trustDirectoryMap(rows: DataDoorTrustRow[] | null | undefined): Map<
  string,
  {
    key: string;
    name: string;
    type: string;
    typeLabel: string;
    code: string | null;
    region: string | null;
    postcode: string | null;
    icbCode: string | null;
    icbName: string | null;
    lat: number | null;
    lon: number | null;
  }
> {
  const map = new Map<
    string,
    {
      key: string;
      name: string;
      type: string;
      typeLabel: string;
      code: string | null;
      region: string | null;
      postcode: string | null;
      icbCode: string | null;
      icbName: string | null;
      lat: number | null;
      lon: number | null;
    }
  >();
  for (const row of rows ?? []) {
    const [
      key,
      name,
      type,
      typeLabel,
      code,
      region,
      postcode,
      icbCode,
      icbName,
      lat,
      lon,
    ] = row;
    map.set(key, {
      key,
      name,
      type,
      typeLabel,
      code: code ?? null,
      region: region ?? null,
      postcode: postcode ?? null,
      icbCode: icbCode ?? null,
      icbName: icbName ?? null,
      lat: finiteNumber(lat),
      lon: finiteNumber(lon),
    });
  }
  return map;
}

export function rowsFromSparseMetric(
  metricId: string,
  sparse: DataDoorSparseMetric,
  trusts: ReturnType<typeof trustDirectoryMap>,
): { rows: MetricValueRow[]; missing: MetricMissingRow[] } {
  const rows: MetricValueRow[] = [];
  const holderKeys = new Set<string>();
  for (const [key, value, period] of sparse.has) {
    const trust = trusts.get(key);
    if (!trust) continue;
    holderKeys.add(key);
    rows.push({
      key,
      name: trust.name,
      type: trust.type,
      typeLabel: trust.typeLabel,
      value,
      period,
      icbCode: trust.icbCode,
      icbName: trust.icbName,
      region: trust.region,
      postcode: trust.postcode,
      lat: trust.lat,
      lon: trust.lon,
    });
  }
  const applicable = new Set(sparse.applicable_types);
  const missing: MetricMissingRow[] = [];
  for (const trust of trusts.values()) {
    if (!applicable.has(trust.type)) continue;
    if (holderKeys.has(trust.key)) continue;
    missing.push({
      key: trust.key,
      name: trust.name,
      type: trust.type,
      typeLabel: trust.typeLabel,
    });
  }
  missing.sort((left, right) => left.name.localeCompare(right.name) || left.key.localeCompare(right.key));
  void metricId;
  return { rows, missing };
}

/* ---------- Map colour scale ---------- */

export type MapLegendBin = {
  colour: string;
  label: string;
  count: number;
};

export type MapColouring = {
  kind: 'numeric' | 'categorical' | 'text-neutral' | 'empty';
  legendTitle: string;
  bins: MapLegendBin[];
  colourFor: (value: string | number) => string;
};

export function buildMapColouring(
  rows: MetricValueRow[],
  metric: Pick<DataDoorMetric, 'value_type' | 'unit'>,
): MapColouring {
  if (rows.length === 0) {
    return {
      kind: 'empty',
      legendTitle: metric.unit ? `Value (${metric.unit})` : 'Value',
      bins: [],
      colourFor: () => '#64748b',
    };
  }
  if (metric.value_type === 'text') {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const label = String(row.value);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const labels = [...counts.keys()].sort((left, right) => left.localeCompare(right));
    if (labels.length <= TEXT_PALETTE.length) {
      const colourByLabel = new Map(labels.map((label, index) => [label, TEXT_PALETTE[index]]));
      return {
        kind: 'categorical',
        legendTitle: 'Published value',
        bins: labels.map((label) => ({
          colour: colourByLabel.get(label) ?? TEXT_PALETTE[0],
          label,
          count: counts.get(label) ?? 0,
        })),
        colourFor: (value) => colourByLabel.get(String(value)) ?? '#64748b',
      };
    }
    return {
      kind: 'text-neutral',
      legendTitle: 'Published text value',
      bins: [
        {
          colour: '#2563eb',
          label: `${labels.length} different text values; tap a marker to read the published value`,
          count: rows.length,
        },
      ],
      colourFor: () => '#2563eb',
    };
  }

  const values = rows
    .map((row) => Number(row.value))
    .filter((value) => Number.isFinite(value))
    .sort((left, right) => left - right);
  if (values.length === 0) {
    return {
      kind: 'empty',
      legendTitle: metric.unit ? `Value (${metric.unit})` : 'Value',
      bins: [],
      colourFor: () => '#64748b',
    };
  }
  const unique = [...new Set(values)];
  if (unique.length === 1) {
    const colour = MAP_PALETTE[MAP_PALETTE.length - 1];
    const label = formatDoorValue(unique[0], metric.unit);
    return {
      kind: 'numeric',
      legendTitle: metric.unit ? `Value (${metric.unit})` : 'Value (no unit published)',
      bins: [{ colour, label, count: values.length }],
      colourFor: () => colour,
    };
  }

  const classCount = Math.min(MAP_PALETTE.length, unique.length);
  const rawBounds: number[] = [];
  for (let index = 0; index <= classCount; index += 1) {
    const position = Math.min(values.length - 1, Math.floor((index * values.length) / classCount));
    rawBounds.push(values[position]);
  }
  rawBounds[0] = values[0];
  rawBounds[rawBounds.length - 1] = values[values.length - 1];
  const bounds = [...new Set(rawBounds)].sort((left, right) => left - right);
  if (bounds.length < 2) {
    const colour = MAP_PALETTE[MAP_PALETTE.length - 1];
    const label = formatDoorValue(unique[0], metric.unit);
    return {
      kind: 'numeric',
      legendTitle: metric.unit ? `Value (${metric.unit})` : 'Value (no unit published)',
      bins: [{ colour, label, count: values.length }],
      colourFor: () => colour,
    };
  }
  const ranges: { min: number; max: number; colour: string; label: string }[] = [];
  const rangeCount = bounds.length - 1;
  for (let index = 0; index < rangeCount; index += 1) {
    const paletteIndex = Math.round((index * (MAP_PALETTE.length - 1)) / Math.max(1, rangeCount - 1));
    const colour = MAP_PALETTE[paletteIndex];
    const min = bounds[index];
    const max = bounds[index + 1];
    const label =
      index === rangeCount - 1
        ? `${formatDoorValue(min, metric.unit)} to ${formatDoorValue(max, metric.unit)}`
        : `${formatDoorValue(min, metric.unit)} to under ${formatDoorValue(max, metric.unit)}`;
    ranges.push({ min, max, colour, label });
  }
  const colourFor = (value: string | number): string => {
    const number = Number(value);
    if (!Number.isFinite(number)) return '#64748b';
    for (let index = 0; index < ranges.length; index += 1) {
      const range = ranges[index];
      if (index === ranges.length - 1) {
        if (number >= range.min) return range.colour;
      } else if (number >= range.min && number < range.max) {
        return range.colour;
      }
    }
    return ranges[0]?.colour ?? MAP_PALETTE[0];
  };
  const counts = new Map<string, number>();
  for (const value of values) {
    const colour = colourFor(value);
    counts.set(colour, (counts.get(colour) ?? 0) + 1);
  }
  return {
    kind: 'numeric',
    legendTitle: metric.unit ? `Value (${metric.unit})` : 'Value (no unit published)',
    bins: ranges.map((range) => ({
      colour: range.colour,
      label: range.label,
      count: counts.get(range.colour) ?? 0,
    })),
    colourFor,
  };
}

/* ---------- ICB and region breakdowns ---------- */

export type BreakdownRow = {
  key: string;
  name: string;
  providersWithValue: number;
  median: number | null;
  medianLabel: string;
  periodLabel: string;
  tooFew: boolean;
};

export type UnplacedProvider = {
  key: string;
  name: string;
  reason: string;
};

export type BreakdownResult = {
  field: 'icb' | 'region';
  rows: BreakdownRow[];
  placedCount: number;
  unplaced: UnplacedProvider[];
  excludedAreaRows: number;
  method: string;
};

function medianOf(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

function periodSummary(periods: string[]): string {
  const values = [...new Set(periods)].sort();
  if (values.length === 0) return 'Period not held';
  if (values.length === 1) return values[0];
  if (values.length <= 3) return values.join(', ');
  return `${values[0]} to ${values[values.length - 1]}`;
}

export function buildBreakdown(
  rows: MetricValueRow[],
  metric: Pick<DataDoorMetric, 'value_type' | 'unit'>,
  field: 'icb' | 'region',
): BreakdownResult {
  const groups = new Map<
    string,
    {
      name: string;
      values: number[];
      numeric: boolean;
      periods: string[];
      providers: number;
    }
  >();
  const unplaced: UnplacedProvider[] = [];
  let excludedAreaRows = 0;
  let placedCount = 0;

  for (const row of rows) {
    if (NON_MEMBER_TYPES.has(row.type)) {
      excludedAreaRows += 1;
      continue;
    }
    const isIcb = field === 'icb';
    const groupKey = isIcb ? row.icbCode : row.region;
    if (!groupKey) {
      unplaced.push({
        key: row.key,
        name: row.name,
        reason: isIcb
          ? 'No ICB membership recorded in the atlas.'
          : 'No region recorded in the atlas.',
      });
      continue;
    }
    const groupName = isIcb ? row.icbName || row.icbCode || groupKey : groupKey;
    const group = groups.get(groupKey) ?? {
      name: groupName,
      values: [],
      numeric: true,
      periods: [],
      providers: 0,
    };
    group.providers += 1;
    group.periods.push(row.period);
    const numeric = Number(row.value);
    if (metric.value_type === 'text' || !Number.isFinite(numeric)) {
      group.numeric = false;
    } else {
      group.values.push(numeric);
    }
    groups.set(groupKey, group);
  }

  const numericMetric = metric.value_type !== 'text';
  const breakdownRows: BreakdownRow[] = [...groups.values()]
    .map((group) => {
      const canMedian = numericMetric && group.numeric && group.values.length > 0;
      const median = canMedian ? medianOf(group.values) : null;
      return {
        key: group.name,
        name: group.name,
        providersWithValue: group.providers,
        median,
        medianLabel: canMedian
          ? formatDoorValue(median as number, metric.unit)
          : numericMetric
            ? 'Not calculated'
            : 'Not calculated for text values',
        periodLabel: periodSummary(group.periods),
        tooFew: group.providers < TOO_FEW_PROVIDERS,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));

  placedCount = breakdownRows.reduce((total, row) => total + row.providersWithValue, 0);
  unplaced.sort((left, right) => left.name.localeCompare(right.name) || left.key.localeCompare(right.key));

  const fieldLabel = field === 'icb' ? 'ICB' : 'region';
  const member = field === 'icb' ? 'its ICB membership' : 'its region';
  const method = numericMetric
    ? `How the ${fieldLabel} figures are made: take each provider's latest held value for this metric, group providers by ${member} recorded in the atlas, then show how many providers hold a value and the median of their values. The median is not weighted by list size or population. Groups with fewer than ${TOO_FEW_PROVIDERS} providers are labelled. ICB, region and England rows are area totals, not member providers, and are left out. No England total is recalculated, and providers without a value are not counted.`
    : `How the ${fieldLabel} figures are made: text values cannot be averaged, so this table shows only how many providers hold a value for this metric by ${member} recorded in the atlas. Groups with fewer than ${TOO_FEW_PROVIDERS} providers are labelled. ICB, region and England rows are area totals, not member providers, and are left out. Providers without a value are not counted.`;

  return {
    field,
    rows: breakdownRows,
    placedCount,
    unplaced,
    excludedAreaRows,
    method,
  };
}

export function notMappedRows(rows: MetricValueRow[]): MetricValueRow[] {
  return rows
    .filter((row) => !(finiteNumber(row.lat) !== null && finiteNumber(row.lon) !== null))
    .sort((left, right) => left.name.localeCompare(right.name) || left.key.localeCompare(right.key));
}

export function mappedRows(rows: MetricValueRow[]): MetricValueRow[] {
  return rows.filter(
    (row) => finiteNumber(row.lat) !== null && finiteNumber(row.lon) !== null,
  );
}
