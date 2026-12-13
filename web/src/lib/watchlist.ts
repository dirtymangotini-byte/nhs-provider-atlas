export type WatchEntry =
  | { id: string; kind: 'trust'; code: string; name: string }
  | { id: string; kind: 'metric'; code: string; name: string };

const KEY = 'atlas.watchlist.v1';
const EVENT = 'atlas:watchlist';

function read(): WatchEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (row): row is WatchEntry =>
        Boolean(row) &&
        typeof row === 'object' &&
        ((row as WatchEntry).kind === 'trust' || (row as WatchEntry).kind === 'metric') &&
        typeof (row as WatchEntry).code === 'string' &&
        typeof (row as WatchEntry).name === 'string' &&
        typeof (row as WatchEntry).id === 'string',
    );
  } catch {
    return [];
  }
}

function write(rows: WatchEntry[]): void {
  window.localStorage.setItem(KEY, JSON.stringify(rows));
  window.dispatchEvent(new Event(EVENT));
}

export function listWatchlist(): WatchEntry[] {
  return read();
}

export function addWatchEntry(entry: Omit<WatchEntry, 'id'>): void {
  const rows = read();
  if (rows.some((row) => row.kind === entry.kind && row.code === entry.code)) return;
  write([
    ...rows,
    { ...entry, id: `${entry.kind}-${entry.code}` } as WatchEntry,
  ]);
}

export function removeWatchEntry(id: string): void {
  write(read().filter((row) => row.id !== id));
}

export function subscribeWatchlist(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const local = () => callback();
  const storage = (event: StorageEvent) => {
    if (event.key === KEY) callback();
  };
  window.addEventListener(EVENT, local);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(EVENT, local);
    window.removeEventListener('storage', storage);
  };
}
