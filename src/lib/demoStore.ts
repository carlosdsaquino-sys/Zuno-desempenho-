const PREFIX = 'sigep_demo_';

function key(table: string) {
  return PREFIX + table;
}

export function demoList<T>(table: string): T[] {
  try {
    const raw = localStorage.getItem(key(table));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function demoSaveList<T>(table: string, rows: T[]) {
  localStorage.setItem(key(table), JSON.stringify(rows));
}

export function demoInsert<T extends { id?: string }>(table: string, row: T): T {
  const rows = demoList<T>(table);
  const withId = { ...row, id: row.id || crypto.randomUUID() } as T;
  rows.unshift(withId);
  demoSaveList(table, rows);
  return withId;
}

export function demoUpdate<T extends { id: string }>(table: string, id: string, patch: Partial<T>): T | null {
  const rows = demoList<T>(table);
  const idx = rows.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  rows[idx] = { ...rows[idx], ...patch };
  demoSaveList(table, rows);
  return rows[idx];
}

export function demoDelete<T extends { id: string }>(table: string, id: string): boolean {
  const rows = demoList<T>(table);
  const next = rows.filter((r) => r.id !== id);
  const changed = next.length !== rows.length;
  if (changed) demoSaveList(table, next);
  return changed;
}

export function demoNextCode(table: string, prefix: string): string {
  const rows = demoList<{ code?: string }>(table);
  let max = 0;
  for (const r of rows) {
    const m = String(r.code || '').match(/(\d+)/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(4, '0')}`;
}
