export type SavedView = {
  id: string;
  name: string;
  note: string;
  url: string;
  createdAt: string;
};

const KEY = 'atlas.savedViews.v1';
const EVENT = 'atlas:saved-views';

function read(): SavedView[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (row): row is SavedView =>
        Boolean(row) &&
        typeof row === 'object' &&
        typeof (row as SavedView).id === 'string' &&
        typeof (row as SavedView).name === 'string' &&
        typeof (row as SavedView).url === 'string',
    );
  } catch {
    return [];
  }
}

function write(rows: SavedView[]): void {
  window.localStorage.setItem(KEY, JSON.stringify(rows));
  window.dispatchEvent(new Event(EVENT));
}

export function listSavedViews(): SavedView[] {
  return read().sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export function saveView(input: { name: string; note: string; url: string }): SavedView | null {
  const name = input.name.trim();
  const url = input.url.trim();
  if (!name || !url) return null;
  const row: SavedView = {
    id: `view-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    note: input.note.trim(),
    url,
    createdAt: new Date().toISOString(),
  };
  write([...read(), row]);
  return row;
}

export function renameView(id: string, name: string, note: string): void {
  const clean = name.trim();
  if (!clean) return;
  write(read().map((row) => (row.id === id ? { ...row, name: clean, note: note.trim() } : row)));
}

export function deleteView(id: string): void {
  write(read().filter((row) => row.id !== id));
}

export function exportSavedViews(): string {
  return JSON.stringify(
    {
      schema: 'atlas-saved-views/1',
      exportedAt: new Date().toISOString(),
      note: 'A saved view is a link to come back to. It is not an alert and sends no email.',
      views: listSavedViews(),
    },
    null,
    2,
  );
}

export function subscribeSavedViews(callback: () => void): () => void {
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
