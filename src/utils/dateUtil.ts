/**
 * Pure date formatting helpers (no expo imports — unit-testable)
 */
export function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Tanggal kalender lokal perangkat (YYYY-MM-DD).
 * Jangan pakai toISOString(): itu UTC, sehingga sebelum pukul 07.00 WIB hasilnya tanggal kemarin.
 */
export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** True hanya untuk tanggal kalender nyata berformat YYYY-MM-DD. */
export function isValidDateString(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return toLocalDateString(date) === value;
}

/** Geser tanggal YYYY-MM-DD sebanyak n hari. */
export function addDays(value: string, days: number): string {
  const [y, m, d] = value.split('-').map(Number);
  return toLocalDateString(new Date(y, m - 1, d + days));
}

/**
 * Minggu-minggu dalam satu bulan (Senin dulu) untuk kalender; null = sel kosong.
 * `month` berbasis 0 seperti Date.
 */
export function buildMonthGrid(year: number, month: number): (string | null)[][] {
  const leading = (new Date(year, month, 1).getDay() + 6) % 7;
  const dayCount = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = Array(leading).fill(null);
  for (let day = 1; day <= dayCount; day++) cells.push(toLocalDateString(new Date(year, month, day)));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Selisih hari kalender (to - from), aman terhadap zona waktu. */
export function daysBetween(from: string, to: string): number {
  const utc = (v: string) => {
    const [y, m, d] = v.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}
