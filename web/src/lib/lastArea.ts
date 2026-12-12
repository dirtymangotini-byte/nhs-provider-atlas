export type LastArea = {
  kind: 'icb' | 'region';
  code: string;
};

const KEY = 'provider-atlas:last-area';

export function readLastArea(): LastArea | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastArea>;
    if ((parsed.kind === 'icb' || parsed.kind === 'region') && parsed.code) {
      return { kind: parsed.kind, code: parsed.code };
    }
  } catch {
    // Storage can be blocked or hold an old value. Neither should stop the page.
  }
  return null;
}

export function rememberArea(kind: LastArea['kind'], code: string | null): void {
  if (typeof window === 'undefined' || !code) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ kind, code }));
  } catch {
    // A blocked storage write is not an error for the reader.
  }
}
