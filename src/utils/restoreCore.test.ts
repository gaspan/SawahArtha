/**
 * Tes restore dengan SQLite sungguhan (node:sqlite) dan skema asli aplikasi.
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { type SQLiteDatabase } from 'expo-sqlite';
import { openTestDb as openDb } from '../database/testDb';
import { addDebt, addPayment, getDebts } from '../database/debtService';
import { BACKUP_TABLES, ensureRowUids, restorePayload, type PhotoResolver } from './restoreCore';
import { type BackupPayload } from './backupCore';

type Any = any;

async function dump(db: SQLiteDatabase, withUid = true): Promise<BackupPayload> {
  if (withUid) await ensureRowUids(db);
  const data: Record<string, Any[]> = {};
  for (const t of [...BACKUP_TABLES, 'settings']) data[t] = await db.getAllAsync<Any>(`SELECT * FROM ${t}`);
  if (!withUid) for (const rows of Object.values(data)) for (const r of rows) delete r.uid;
  return JSON.parse(JSON.stringify({ app: 'SawahArtha', formatVersion: 2, exportedAt: '', data }));
}

const addExpense = async (db: SQLiteDatabase, title: string, plot: number | null = null) =>
  (await db.runAsync(
    "INSERT INTO expenses (title, amount, category, season_code, date, plot_id) VALUES (?, 1000, 'Pupuk', 'MT-2026-1', '2026-08-01', ?)",
    [title, plot],
  )).lastInsertRowId;
const addPlot = async (db: SQLiteDatabase, name: string) =>
  (await db.runAsync("INSERT INTO plots (season_code, name, date) VALUES ('MT-2026-1', ?, '2026-08-01')", [name])).lastInsertRowId;
const titles = async (db: SQLiteDatabase) =>
  (await db.getAllAsync<Any>('SELECT title FROM expenses ORDER BY title')).map((r) => r.title);
const noPhoto: PhotoResolver = async () => null;

describe('restorePayload', () => {
  it('ID yang bentrok tidak menghilangkan data, dan relasi petak tetap benar', async () => {
    const a = await openDb();
    await addExpense(a, 'Pupuk lama', await addPlot(a, 'Utara'));
    const b = await openDb();
    await addExpense(b, 'Catatan HP baru', await addPlot(b, 'Selatan'));

    await restorePayload(b, await dump(a), noPhoto);
    assert.deepEqual(await titles(b), ['Catatan HP baru', 'Pupuk lama']);
    const row = await b.getFirstAsync<Any>(
      "SELECT p.name FROM expenses e JOIN plots p ON p.id = e.plot_id WHERE e.title = 'Pupuk lama'");
    assert.equal(row.name, 'Utara');
  });

  for (const withUid of [true, false]) {
    it(`restore dua kali tidak menggandakan (${withUid ? 'uid' : 'backup lama'})`, async () => {
      const a = await openDb();
      await addExpense(a, 'Urea');
      await addExpense(a, 'Urea'); // dua catatan identik yang sah
      const backup = await dump(a, withUid);
      const b = await openDb();
      await addExpense(b, 'Lain');
      await restorePayload(b, backup, noPhoto);
      const again = await restorePayload(b, backup, noPhoto);
      assert.deepEqual(await titles(b), ['Lain', 'Urea', 'Urea']);
      assert.equal(again.total, 0);
    });

    it(`catatan yang diedit setelah backup tidak ditimpa/digandakan (${withUid ? 'uid' : 'backup lama'})`, async () => {
      const a = await openDb();
      await addExpense(a, 'Urea');
      const backup = await dump(a, withUid);
      await a.runAsync('UPDATE expenses SET amount = 2500');
      await restorePayload(a, backup, noPhoto);
      assert.deepEqual((await a.getAllAsync<Any>('SELECT amount FROM expenses')).map((r) => r.amount), [2500]);
    });
  }

  it('musim berkode sama dengan ID berbeda tidak menggagalkan restore', async () => {
    const a = await openDb();
    const backup = await dump(a);
    backup.data.seasons = [{ ...(backup.data.seasons[0] as object), id: 9 }];
    const b = await openDb();
    await addExpense(b, 'x');
    await restorePayload(b, backup, noPhoto);
    assert.equal((await b.getAllAsync('SELECT * FROM seasons')).length, 1);
  });

  it('instalasi baru mengambil musim aktif, luas, anggaran, dan pengaturan dari backup', async () => {
    const a = await openDb();
    await a.execAsync(`
      UPDATE seasons SET is_active = 0, land_size_m2 = 5000;
      INSERT INTO seasons (season_code, is_active, land_size_m2, ref_price_per_kg) VALUES ('MT-2026-2', 1, 7000, 6800);
      INSERT INTO budgets (season_code, category, amount) VALUES ('MT-2026-1', 'Pupuk', 123);
      INSERT OR REPLACE INTO settings VALUES ('theme','dark'), ('notifications_enabled','1'), ('last_backup_at','x');
    `);
    const b = await openDb();
    await restorePayload(b, await dump(a), noPhoto);
    const seasons = await b.getAllAsync<Any>('SELECT * FROM seasons ORDER BY season_code');
    assert.deepEqual(seasons.map((s) => [s.land_size_m2, s.is_active]), [[5000, 0], [7000, 1]]);
    assert.equal((await b.getFirstAsync<Any>("SELECT amount FROM budgets WHERE category = 'Pupuk'")).amount, 123);
    const keys = (await b.getAllAsync<Any>('SELECT key FROM settings')).map((r) => r.key);
    assert.ok(keys.includes('theme'));
    assert.ok(!keys.includes('notifications_enabled') && !keys.includes('last_backup_at'));
  });

  it('cicilan baru menambah paid_amount hutang yang sudah ada', async () => {
    const a = await openDb();
    const id = await addDebt(a, { season_code: 'MT-2026-1', type: 'loan_in', counterparty: 'Budi', amount: 1000 });
    const b = await openDb();
    await addExpense(b, 'x');
    await restorePayload(b, await dump(a), noPhoto);
    await addPayment(a, id, 1000, '2026-09-01');
    const backup = await dump(a);
    await restorePayload(b, backup, noPhoto);
    await restorePayload(b, backup, noPhoto);
    const [d] = await getDebts(b, 'MT-2026-1');
    assert.deepEqual([d.paid_amount, d.is_settled], [1000, 1]);
  });

  it('foto dipulihkan ke lokasi baru; yang tidak tersedia dilaporkan', async () => {
    const a = await openDb();
    await a.execAsync(`INSERT INTO diary_photos (season_code, image_uri, taken_at) VALUES
      ('MT-2026-1', 'file:///lama/a.jpg', '2026-08-01'), ('MT-2026-1', 'file:///lama/b.jpg', '2026-08-02')`);
    const b = await openDb();
    const res = await restorePayload(b, await dump(a), async (u) => (u.endsWith('a.jpg') ? 'file:///baru/a.jpg' : null));
    assert.equal(res.skippedPhotos, 1);
    assert.deepEqual((await b.getAllAsync<Any>('SELECT image_uri FROM diary_photos')).map((r) => r.image_uri), ['file:///baru/a.jpg']);
  });

  it('kegagalan di tengah jalan membatalkan semuanya', async () => {
    const a = await openDb();
    await addExpense(a, 'Urea');
    const backup = await dump(a);
    backup.data.sales = [{ id: 1, season_code: 'MT-2026-1', gkg_sold: null }];
    const b = await openDb();
    await assert.rejects(restorePayload(b, backup, noPhoto));
    assert.deepEqual(await titles(b), []);
  });
});

describe('pelunasan hutang berbunga', () => {
  it('baru lunas setelah bunganya terbayar', async () => {
    const db = await openDb();
    const id = await addDebt(db, { season_code: 'MT-2026-1', type: 'loan_in', counterparty: 'Bank', amount: 1_000_000, interest_rate: 12 });
    await db.runAsync("UPDATE debts SET date = '2026-01-10'");
    await addPayment(db, id, 1_000_000, '2026-07-10');
    assert.equal((await getDebts(db, 'MT-2026-1'))[0].is_settled, 0);
    await addPayment(db, id, 60_000, '2026-07-10');
    assert.equal((await getDebts(db, 'MT-2026-1'))[0].is_settled, 1);
  });
});
