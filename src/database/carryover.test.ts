/**
 * Tes bawa saldo ke musim baru (skema asli di SQLite memori)
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { type SQLiteDatabase } from 'expo-sqlite';
import { openTestDb } from './testDb';
import { DEFAULT_SEASON } from './init';
import { getCarryPreview, startSeason } from './carryoverService';
import { addDebt, addPayment, deleteDebt, getDebts, sumDebts } from './debtService';
import { addPlot, getPlots } from './plotService';
import { addSale, getAllSales, getTotalGKGSold, getTotalRevenue, getWeightedAvgPrice } from './salesService';
import { getTotalGKG } from './incomeService';
import { getActiveSeason, getAllSeasons } from './seasonService';
import { computeSeasonStock, getSeasonCarry } from '../utils/seasonStock';
import { computePlotProfits } from '../utils/plotProfit';
import { resolveRefPrice } from '../utils/zakat';
import { BACKUP_TABLES, ensureRowUids, restorePayload } from '../utils/restoreCore';

const A = DEFAULT_SEASON;
const B = 'MT-B';
const C = 'MT-C';
const ALL = { plots: true, stock: true, debts: true };

const harvest = (db: SQLiteDatabase, season: string, gkg: number) =>
  db.runAsync(
    'INSERT INTO income (gkp_weight, gkg_weight, net_gkp, season_code, date) VALUES (?, ?, ?, ?, ?)',
    [gkg / 0.8, gkg, gkg / 0.8, season, '2026-09-01']
  );
const sell = (db: SQLiteDatabase, season_code: string, kg: number, price: number) =>
  addSale(db, { season_code, gkg_sold: kg, price_per_kg: price, total_revenue: kg * price });
const start = (db: SQLiteDatabase, fromSeason: string, seasonCode: string, carry = ALL) =>
  startSeason(db, { seasonCode, landSizeM2: 1400, fromSeason, carry });

async function stockOf(db: SQLiteDatabase, season: string) {
  const seasons = await getAllSeasons(db);
  const refPrice = resolveRefPrice(
    seasons.find((s) => s.season_code === season)?.ref_price_per_kg,
    await getWeightedAvgPrice(db, season)
  );
  const carry = getSeasonCarry(seasons, season);
  const stock = computeSeasonStock({
    harvestedGkg: await getTotalGKG(db, season),
    soldGkg: await getTotalGKGSold(db, season),
    salesRevenue: await getTotalRevenue(db, season),
    refPrice,
    carry,
  });
  return { ...stock, refPrice, carry };
}

describe('bawa sisa gabah', () => {
  it('laba musim lama tetap, musim baru hanya mendapat selisih harga', async () => {
    const db = await openTestDb();
    await harvest(db, A, 1000);
    await sell(db, A, 600, 6000);
    const before = await stockOf(db, A);
    await start(db, A, B);

    const after = await stockOf(db, A);
    assert.equal(after.unsoldGkg, 0);
    assert.equal(after.revenueEstimate, before.revenueEstimate);

    const fresh = await stockOf(db, B);
    assert.equal(fresh.unsoldGkg, 400);
    assert.equal(fresh.revenueEstimate, 0);
    await sell(db, B, 400, 6500);
    assert.equal((await stockOf(db, B)).revenueEstimate, 400 * 500);
    assert.equal(await getTotalGKG(db, B), 0); // tidak kena zakat dua kali
  });

  it('sisa gabah bisa dibawa lagi ke musim ketiga', async () => {
    const db = await openTestDb();
    await harvest(db, A, 1000);
    await sell(db, A, 600, 6000);
    await start(db, A, B);
    await sell(db, B, 100, 7000);
    await start(db, B, C);
    assert.equal((await stockOf(db, B)).unsoldGkg, 0);
    assert.equal((await stockOf(db, B)).revenueEstimate, 100 * 1000);
    assert.equal((await stockOf(db, C)).unsoldGkg, 300);
  });

  it('tanpa harga acuan, seluruh hasil jualnya masuk musim baru', async () => {
    const db = await openTestDb();
    await harvest(db, A, 200);
    await start(db, A, B);
    await sell(db, B, 200, 6000);
    assert.equal((await stockOf(db, A)).revenueEstimate, 0);
    assert.equal((await stockOf(db, B)).revenueEstimate, 1_200_000);
  });

  it('jumlah laba petak + gabah bawaan = laba musim, di musim asal maupun tujuan', async () => {
    const db = await openTestDb();
    await addPlot(db, A, { name: 'Utara', landSizeM2: 600 });
    await addPlot(db, A, { name: 'Selatan', landSizeM2: 400 });
    await harvest(db, A, 1000);
    await sell(db, A, 600, 6000);
    await start(db, A, B);
    await sell(db, B, 250, 6500);
    await harvest(db, B, 500);
    await sell(db, B, 300, 7000);

    for (const season of [A, B]) {
      const s = await stockOf(db, season);
      const report = computePlotProfits({
        plots: await getPlots(db, season),
        expenses: [{ amount: 1_000_000, plot_id: null }],
        harvests: [{ gkg_weight: await getTotalGKG(db, season), plot_id: null }],
        sales: await getAllSales(db, season),
        refPrice: s.refPrice,
        zakatRp: 50_000,
        carry: s.carry,
      });
      const total = report.plots.reduce((t, p) => t + p.profit, 0) + (report.opening?.profit ?? 0);
      assert.ok(Math.abs(total - (s.revenueEstimate - 1_050_000)) < 1e-6, season);
      if (season === B) assert.equal(report.opening?.unsoldValue, 0); // gabah lama terjual lebih dulu
    }
  });
});

describe('bawa hutang', () => {
  async function withDebt() {
    const db = await openTestDb();
    const id = await addDebt(db, { season_code: A, type: 'loan_in', counterparty: 'Koperasi', amount: 1_000_000 });
    await addPayment(db, id, 200_000, '2026-09-01');
    return { db, id };
  }

  it('satu catatan: cicilan baru masuk musim baru, posisi musim lama tidak berubah', async () => {
    const { db, id } = await withDebt();
    const before = sumDebts(await getDebts(db, A));
    await start(db, A, B);
    await addPayment(db, id, 300_000, '2026-12-01');

    assert.deepEqual(sumDebts(await getDebts(db, A)), before);
    assert.deepEqual(sumDebts(await getDebts(db, B)), { principal: 0, paid: 300_000, remaining: 500_000 });
    assert.equal((await getDebts(db, A))[0].carried_to, B);
    assert.equal((await getDebts(db, B))[0].carried_from, A);
    assert.equal((await db.getAllAsync('SELECT id FROM debts')).length, 1);
  });

  it('berantai ke musim ketiga, lalu lunas dan tidak dibawa lagi', async () => {
    const { db, id } = await withDebt();
    await start(db, A, B);
    await addPayment(db, id, 300_000, '2026-12-01');
    await start(db, B, C);
    await addPayment(db, id, 500_000, '2027-03-01');
    assert.equal(sumDebts(await getDebts(db, B)).remaining, 500_000);
    assert.equal(sumDebts(await getDebts(db, B)).paid, 300_000);
    assert.deepEqual(sumDebts(await getDebts(db, C)), { principal: 0, paid: 500_000, remaining: 0 });
    assert.equal((await getCarryPreview(db, C)).loanCount, 0);
  });

  it('hapus hutang membersihkan jejak bawaannya', async () => {
    const { db, id } = await withDebt();
    await start(db, A, B);
    await deleteDebt(db, id);
    assert.deepEqual(await getDebts(db, A), []);
    assert.deepEqual(await db.getAllAsync('SELECT id FROM debt_carryovers'), []);
  });
});

describe('musim baru', () => {
  it('petak disalin beserta lokasinya; pilihan yang dimatikan tidak dibawa', async () => {
    const db = await openTestDb();
    await addPlot(db, A, { name: 'Utara', landSizeM2: 700, latitude: -7.1, longitude: 110.2, location_type: 'point' });
    await addDebt(db, { season_code: A, type: 'loan_out', counterparty: 'Budi', amount: 500_000 });
    await harvest(db, A, 100);
    await start(db, A, B, { plots: true, stock: false, debts: false });

    const [old] = await getPlots(db, A);
    const [copy] = await getPlots(db, B);
    assert.notEqual(copy.id, old.id);
    assert.deepEqual([copy.name, copy.land_size_m2, copy.latitude], ['Utara', 700, -7.1]);
    assert.equal((await stockOf(db, A)).unsoldGkg, 100);
    assert.equal((await stockOf(db, B)).unsoldGkg, 0);
    assert.deepEqual(await getDebts(db, B), []);
    assert.equal((await getActiveSeason(db))?.season_code, B);
  });

  it('kode yang sudah dipakai: semuanya batal', async () => {
    const db = await openTestDb();
    await addPlot(db, A, { name: 'Utara', landSizeM2: 700 });
    await assert.rejects(start(db, A, A));
    assert.equal((await getPlots(db, A)).length, 1);
    assert.equal((await getActiveSeason(db))?.season_code, A);
  });

  it('saldo bawaan ikut backup dan restore, tidak ganda bila diulang', async () => {
    const from = await openTestDb();
    const id = await addDebt(from, { season_code: A, type: 'loan_in', counterparty: 'Koperasi', amount: 1_000_000 });
    await harvest(from, A, 400);
    await start(from, A, B);
    await addPayment(from, id, 250_000, '2026-12-01');
    await ensureRowUids(from);
    const data: Record<string, unknown[]> = {};
    for (const t of BACKUP_TABLES) data[t] = await from.getAllAsync(`SELECT * FROM ${t}`);
    const payload = { app: 'SawahArtha', formatVersion: 2, exportedAt: '', data };

    const to = await openTestDb();
    for (let i = 0; i < 2; i++) await restorePayload(to, payload, async () => null);
    assert.deepEqual(sumDebts(await getDebts(to, A)), { principal: 1_000_000, paid: 0, remaining: 1_000_000 });
    assert.deepEqual(sumDebts(await getDebts(to, B)), { principal: 0, paid: 250_000, remaining: 750_000 });
    assert.equal((await stockOf(to, B)).unsoldGkg, 400);
  });
});
