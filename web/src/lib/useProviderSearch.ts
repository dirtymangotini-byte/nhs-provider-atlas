import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  fetchDataDoorAliases,
  fetchDataDoorProvidersIndex,
  fetchProviderSearch,
} from '../api/client';
import type { DataDoorSearchRow } from '../api/data-door-types';
import { typeLabel } from './format';
import { searchBucket } from './scope';
import { useDebouncedValue } from './useDebounced';

/**
 * Search providers we hold data for: the data-door index covers trusts, ICBs, regions,
 * local authorities, GP practices and rated CQC providers; the directory search covers every
 * directory record by first letter. Results are merged by provider key.
 */
export function useProviderSearch(query: string, enabled = true) {
  const needle = useDebouncedValue(query.trim().toLowerCase(), 200);
  const { data: index, isPending: indexPending } = useQuery({
    queryKey: ['data-door-providers-index'],
    queryFn: fetchDataDoorProvidersIndex,
    staleTime: Infinity,
    retry: false,
    enabled,
  });
  const { data: aliases } = useQuery({
    queryKey: ['data-door-aliases'],
    queryFn: fetchDataDoorAliases,
    staleTime: Infinity,
    retry: false,
    enabled,
  });
  const bucket = needle.length >= 2 ? searchBucket(needle) : null;
  const directory = useQuery({
    queryKey: ['provider-search', bucket],
    queryFn: () => fetchProviderSearch(bucket as string),
    enabled: enabled && Boolean(bucket),
    staleTime: Infinity,
    retry: false,
  });

  const results = useMemo<DataDoorSearchRow[]>(() => {
    if (!enabled || needle.length < 2) return [];
    const byKey = new Map<string, DataDoorSearchRow>();
    for (const row of index ?? []) {
      const haystack = `${row.name} ${row.code ?? ''} ${row.region ?? ''} ${row.postcode ?? ''} ${row.type_label}`.toLowerCase();
      if (haystack.includes(needle)) byKey.set(row.key, row);
    }
    for (const raw of directory.data ?? []) {
      const [id, name, postcode, region, type] = raw;
      const alias = aliases?.[String(id)];
      const key = alias?.key ?? `p-${id}`;
      if (byKey.has(key)) continue;
      const label = alias?.type_label ?? typeLabel(type);
      const row: DataDoorSearchRow = {
        key,
        name: alias?.name ?? name,
        type: alias ? 'directory_alias' : type,
        type_label: label,
        region,
        postcode,
        code: null,
        has_data: false,
      };
      const haystack = `${row.name} ${row.region ?? ''} ${row.postcode ?? ''} ${row.type_label}`.toLowerCase();
      if (haystack.includes(needle)) byKey.set(key, row);
    }
    return [...byKey.values()].sort((left, right) => {
      const leftStart = left.name.toLowerCase().startsWith(needle) ? 0 : 1;
      const rightStart = right.name.toLowerCase().startsWith(needle) ? 0 : 1;
      if (leftStart !== rightStart) return leftStart - rightStart;
      return left.name.localeCompare(right.name);
    });
  }, [aliases, directory.data, enabled, index, needle]);

  return {
    needle,
    results,
    indexPending,
    searchPending: Boolean(bucket) && directory.isPending,
  };
}
