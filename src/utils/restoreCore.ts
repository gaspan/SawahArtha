/**
 * Logika inti backup/restore (tanpa import runtime expo/react-native — unit-testable).
 *
 * ID autoincrement tidak unik antar-HP, jadi baris dicocokkan lewat `uid` dan
 * disisipkan dengan ID baru; relasi (plot_id, debt_id, expense_id) dipetakan ulang.
 */
import { type SQLiteDatabase, type SQLiteBindValue } from 'expo-sqlite';
import { SETTING_KEYS } from '../database/settingsService';
import { type BackupPayload } from './backupCore';

type Row = Record<string, unknown>;

interface TableSpec {
  name: string;
  /** Kolom yang menunjuk tabel lain. `required`: baris dilewati bila induknya tidak ada. */
  refs?: { column: string; table: string; required?: boolean }[];
  /**
   * Backup lama (tanpa uid): ID sama + semua `anchors` sama = baris yang sama.
   * Sengaja ketat: catatan ganda yang terlihat lebih baik daripada catatan yang hilang diam-diam.
   */
  anchors: string[];
}

const PLOT_REF = { column: 'plot_id', table: 'plots' };
const PLANTING_REF = { column: 'planting_id', table: 'plantings' };

// Urutan penting: induk sebelum anak.
const ROW_TABLES: TableSpec[] = [
  { name: 'plots', anchors: ['season_code', 'date', 'name'] },
  { name: 'plantings', refs: [PLOT_REF], anchors: ['season_code', 'planting_date', 'variety'] },
  { name: 'expenses', refs: [PLOT_REF], anchors: ['season_code', 'date', 'title'] },
  { name: 'income', refs: [PLOT_REF], anchors: ['season_code', 'date', 'gkp_weight'] },
  { name: 'sales', refs: [PLOT_REF], anchors: ['season_code', 'date', 'gkg_sold'] },
  { name: 'budget_logs', anchors: ['season_code', 'category', 'changed_at'] },
  { name: 'debts', anchors: ['season_code', 'date', 'counterparty', 'amount'] },
  {
    name: 'debt_payments',
    refs: [{ column: 'debt_id', table: 'debts', required: true }],
    anchors: ['debt_id', 'payment_date', 'amount'],
  },
  {
    name: 'debt_carryovers',
    refs: [{ column: 'debt_id', table: 'debts', required: true }],
    anchors: ['debt_id', 'from_season', 'to_season'],
  },
  { name: 'farming_activities', refs: [PLOT_REF, PLANTING_REF], anchors: ['season_code', 'date', 'title'] },
  { name: 'diary_photos', refs: [PLOT_REF], anchors: ['season_code', 'taken_at'] },
  {
    name: 'receipt_images',
    refs: [{ column: 'expense_id', table: 'expenses', required: true }],
    anchors: ['expense_id', 'image_uri'],
  },
  { name: 'complaints', refs: [PLOT_REF], anchors: ['season_code', 'date', 'symptoms'] },
  {
    name: 'complaint_photos',
    refs: [{ column: 'complaint_id', table: 'complaints', required: true }],
    anchors: ['complaint_id', 'image_uri'],
  },
  { name: 'pesticide_brands', anchors: ['name', 'active_ingredient'] },
];

export const UID_TABLES = ROW_TABLES.map((t) => t.name);
export const PHOTO_TABLES = ['diary_photos', 'receipt_images', 'complaint_photos'];
export const BACKUP_TABLES = ['seasons', 'budgets', ...UID_TABLES];

/** Tidak dipulihkan: milik perangkat ini, bukan data pengguna. */
const DEVICE_SETTINGS: string[] = [
  SETTING_KEYS.lastBackupAt,
  SETTING_KEYS.notificationsEnabled,
  SETTING_KEYS.autoBackupEnabled,
  SETTING_KEYS.autoCloudEnabled,
  SETTING_KEYS.autoBackupState,
];
const KNOWN_SETTINGS: string[] = Object.values(SETTING_KEYS);

const NOT_COMPARED = new Set(['id', 'uid', 'plot_id', 'planting_id', 'task_key', 'image_uri', 'thumbnail_uri']);

export interface RestoreResult {
  counts: Record<string, number>;
  total: number;
  skippedPhotos: number;
}

/** Kembalikan URI foto di perangkat ini, atau null bila berkasnya tidak tersedia. */
export type PhotoResolver = (imageUri: string, table: string) => Promise<string | null>;

/** Beri uid pada baris yang belum punya. Dipanggil sebelum backup & restore. */
export async function ensureRowUids(db: SQLiteDatabase): Promise<void> {
  for (const table of UID_TABLES) {
    await db.runAsync(`UPDATE ${table} SET uid = lower(hex(randomblob(16))) WHERE uid IS NULL`);
  }
}

export function photoBaseName(uri: unknown): string | null {
  const name = String(uri ?? '').split('/').pop() ?? '';
  return /^[\w-][\w.-]*$/.test(name) ? name : null;
}

function toBindValue(v: unknown): SQLiteBindValue {
  if (v === undefined || v === null) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return String(v);
}

function rowsOf(payload: BackupPayload, table: string): Row[] {
  const rows = payload.data[table];
  if (!Array.isArray(rows)) return [];
  return rows.filter((r): r is Row => !!r && typeof r === 'object');
}

async function columnsOf(db: SQLiteDatabase, table: string): Promise<Set<string>> {
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  return new Set(cols.map((c) => c.name));
}

/** Sisipkan baris dengan ID baru; kolom yang tidak dikenal skema diabaikan. */
async function insertRow(
  db: SQLiteDatabase,
  table: string,
  columns: Set<string>,
  row: Row
): Promise<number> {
  const keys = Object.keys(row).filter((k) => k !== 'id' && columns.has(k));
  const res = await db.runAsync(
    `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
    keys.map((k) => toBindValue(row[k]))
  );
  return res.lastInsertRowId;
}

/** Boleh terisi pada instalasi baru: log bawaan, dan merek yang tidak terikat musim. */
const NOT_SEASON_DATA = ['budget_logs', 'pesticide_brands'];

/** Instalasi baru: hanya musim bawaan, belum ada catatan maupun anggaran yang diubah. */
async function isFreshInstall(db: SQLiteDatabase): Promise<boolean> {
  const count = async (sql: string) =>
    (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${sql}`))?.n ?? 0;
  if ((await count('seasons')) > 1) return false;
  if ((await count("budget_logs WHERE action <> 'seed'")) > 0) return false;
  for (const table of UID_TABLES) {
    if (!NOT_SEASON_DATA.includes(table) && (await count(table)) > 0) return false;
  }
  return true;
}

const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);

function findLegacyMatch(spec: TableSpec, row: Row, local: Row[], claimed: Set<number>): Row | undefined {
  const free = local.filter((l) => !claimed.has(l.id as number));
  if (!row.uid) {
    const byId = free.find(
      (l) =>
        l.id === row.id &&
        spec.anchors.every((c) => same(l[c], row[c]))
    );
    if (byId) return byId;
  }
  const keys = Object.keys(row).filter((k) => !NOT_COMPARED.has(k));
  // Nama berkas foto tidak berubah saat dipulihkan, jadi nama berbeda = foto berbeda.
  return free.find(
    (l) =>
      photoBaseName(l.image_uri) === photoBaseName(row.image_uri) &&
      keys.every((k) => !(k in l) || same(l[k], row[k]))
  );
}

async function restoreSettings(db: SQLiteDatabase, rows: Row[], fresh: boolean): Promise<void> {
  for (const row of rows) {
    const key = String(row.key ?? '');
    if (!KNOWN_SETTINGS.includes(key) || DEVICE_SETTINGS.includes(key)) continue;
    if (typeof row.value !== 'string' || row.value === '') continue;
    const local = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    const keepLocal = !fresh || key === SETTING_KEYS.appsScriptUrl;
    if (local?.value && keepLocal) continue;
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, row.value]);
  }
}

/**
 * Gabungkan backup ke database dalam satu transaksi. Data di perangkat ini tidak
 * ditimpa, kecuali musim & anggaran bawaan pada instalasi yang masih kosong.
 */
export async function restorePayload(
  db: SQLiteDatabase,
  payload: BackupPayload,
  resolvePhoto: PhotoResolver
): Promise<RestoreResult> {
  const counts: Record<string, number> = {};
  let skippedPhotos = 0;

  await db.withTransactionAsync(async () => {
    await ensureRowUids(db);

    const seasons = rowsOf(payload, 'seasons').filter((s) => s.season_code);
    const fresh = seasons.length > 0 && (await isFreshInstall(db));
    if (fresh) {
      await db.runAsync('DELETE FROM budget_logs');
      await db.runAsync('DELETE FROM budgets');
      await db.runAsync('DELETE FROM seasons');
    }

    // Musim: kunci alaminya season_code
    counts.seasons = 0;
    const seasonCols = await columnsOf(db, 'seasons');
    for (const s of seasons) {
      const exists = await db.getFirstAsync('SELECT id FROM seasons WHERE season_code = ?', [
        toBindValue(s.season_code),
      ]);
      if (exists) continue;
      await insertRow(db, 'seasons', seasonCols, { ...s, is_active: 0 });
      counts.seasons++;
    }
    if (fresh) {
      const active = seasons.find((s) => s.is_active) ?? seasons[seasons.length - 1];
      await db.runAsync('UPDATE seasons SET is_active = 1 WHERE season_code = ?', [
        toBindValue(active.season_code),
      ]);
    }

    // Anggaran: kunci alaminya (season_code, category)
    counts.budgets = 0;
    const budgetCols = await columnsOf(db, 'budgets');
    for (const b of rowsOf(payload, 'budgets')) {
      const exists = await db.getFirstAsync(
        'SELECT id FROM budgets WHERE season_code = ? AND category = ?',
        [toBindValue(b.season_code), toBindValue(b.category)]
      );
      if (exists) continue;
      await insertRow(db, 'budgets', budgetCols, b);
      counts.budgets++;
    }

    const idMaps: Record<string, Map<unknown, number>> = {};
    const insertedDebts = new Set<number>();

    for (const spec of ROW_TABLES) {
      const { name } = spec;
      const idMap = (idMaps[name] = new Map<unknown, number>());
      counts[name] = 0;
      const rows = rowsOf(payload, name);
      if (rows.length === 0) continue;

      const columns = await columnsOf(db, name);
      const local = await db.getAllAsync<Row>(`SELECT * FROM ${name}`);
      const localByUid = new Map(local.map((l) => [l.uid, l]));

      // Klaim dulu semua yang cocok lewat uid, supaya pencocokan isi tidak mengambilnya.
      const claimed = new Set<number>();
      for (const row of rows) {
        const match = row.uid ? localByUid.get(row.uid) : undefined;
        if (match) claimed.add(match.id as number);
      }

      for (const original of rows) {
        const row: Row = { ...original };
        let orphan = false;
        for (const ref of spec.refs ?? []) {
          const mapped = row[ref.column] == null ? null : idMaps[ref.table].get(row[ref.column]) ?? null;
          row[ref.column] = mapped;
          if (ref.required && mapped === null) orphan = true;
        }
        if (orphan) continue;

        const match =
          (row.uid ? localByUid.get(row.uid) : undefined) ?? findLegacyMatch(spec, row, local, claimed);
        if (match) {
          claimed.add(match.id as number);
          idMap.set(original.id, match.id as number);
          continue;
        }

        if (PHOTO_TABLES.includes(name)) {
          const uri = await resolvePhoto(String(row.image_uri ?? ''), name);
          if (!uri) {
            skippedPhotos++;
            continue;
          }
          row.image_uri = uri;
          row.thumbnail_uri = null;
        }

        const newId = await insertRow(db, name, columns, row);
        idMap.set(original.id, newId);
        counts[name]++;

        if (name === 'debts') insertedDebts.add(newId);
        // Cicilan baru untuk hutang yang sudah ada di sini belum terhitung di paid_amount-nya.
        if (name === 'debt_payments' && !insertedDebts.has(row.debt_id as number)) {
          await db.runAsync('UPDATE debts SET paid_amount = paid_amount + ? WHERE id = ?', [
            toBindValue(row.amount),
            row.debt_id as number,
          ]);
          const source = rowsOf(payload, 'debts').find((d) => d.id === original.debt_id);
          if (source?.is_settled) {
            await db.runAsync('UPDATE debts SET is_settled = 1 WHERE id = ?', [row.debt_id as number]);
          }
        }
      }
    }

    await db.runAsync(
      'UPDATE expenses SET has_receipt = 0 WHERE has_receipt = 1 AND id NOT IN (SELECT expense_id FROM receipt_images WHERE expense_id IS NOT NULL)'
    );
    await ensureRowUids(db);
    await restoreSettings(db, rowsOf(payload, 'settings'), fresh);
  });

  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { counts, total, skippedPhotos };
}
