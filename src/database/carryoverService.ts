/**
 * CarryoverService - bawa petak, sisa gabah, dan hutang ke musim baru.
 * Aturan nilai gabah ada di utils/seasonStock.ts.
 */
import { type SQLiteDatabase } from 'expo-sqlite';
import { computeSeasonStock, getSeasonCarry } from '../utils/seasonStock';
import { resolveRefPrice } from '../utils/zakat';
import { toLocalDateString } from '../utils/dateUtil';
import { getDebtBalance, getDebts } from './debtService';
import { getAllSeasons } from './seasonService';
import { getTotalGKGSold, getTotalRevenue, getTotalUnpaidRevenue, getWeightedAvgPrice } from './salesService';
import { getTotalGKG } from './incomeService';
import { totalPlotArea } from '../utils/plotCore';
import { getPlots } from './plotService';

export interface CarrySelection {
  plots: boolean;
  stock: boolean;
  debts: boolean;
}

export interface CarryPreview {
  plotCount: number;
  plotAreaM2: number;
  stockKg: number;
  /** Harga acuan musim asal; 0 bila belum ada harga */
  stockPrice: number;
  loanCount: number;
  loanRemaining: number;
  receivableCount: number;
  receivableRemaining: number;
  /** Tetap di musim asal: pengeluaran & penjualan yang belum dibayar */
  unpaidExpenses: number;
  unpaidSales: number;
}

/** Hutang/piutang belum lunas yang sedang dikelola di musim ini. */
async function openDebts(db: SQLiteDatabase, seasonCode: string) {
  return (await getDebts(db, seasonCode)).filter((d) => !d.is_settled && !d.carried_to);
}

export async function getCarryPreview(db: SQLiteDatabase, seasonCode: string): Promise<CarryPreview> {
  const [seasons, harvestedGkg, soldGkg, salesRevenue, avgPrice, plots, debts, unpaidSales, unpaidExpenses] =
    await Promise.all([
      getAllSeasons(db),
      getTotalGKG(db, seasonCode),
      getTotalGKGSold(db, seasonCode),
      getTotalRevenue(db, seasonCode),
      getWeightedAvgPrice(db, seasonCode),
      getPlots(db, seasonCode),
      openDebts(db, seasonCode),
      getTotalUnpaidRevenue(db, seasonCode),
      db.getFirstAsync<{ total: number | null }>(
        'SELECT SUM(amount) AS total FROM expenses WHERE season_code = ? AND is_paid = 0',
        [seasonCode]
      ),
    ]);
  const season = seasons.find((s) => s.season_code === seasonCode);
  const stockPrice = resolveRefPrice(season?.ref_price_per_kg, avgPrice);
  const { unsoldGkg } = computeSeasonStock({
    harvestedGkg,
    soldGkg,
    salesRevenue,
    refPrice: stockPrice,
    carry: getSeasonCarry(seasons, seasonCode),
  });
  const loans = debts.filter((d) => d.type === 'loan_in');
  const receivables = debts.filter((d) => d.type === 'loan_out');
  const remaining = (list: typeof debts) => list.reduce((t, d) => t + getDebtBalance(d).remaining, 0);

  return {
    plotCount: plots.length,
    plotAreaM2: totalPlotArea(plots),
    stockKg: unsoldGkg,
    stockPrice,
    loanCount: loans.length,
    loanRemaining: remaining(loans),
    receivableCount: receivables.length,
    receivableRemaining: remaining(receivables),
    unpaidExpenses: unpaidExpenses?.total ?? 0,
    unpaidSales,
  };
}

/** Buat musim baru yang aktif sekaligus membawa saldo terpilih, dalam satu transaksi. */
export async function startSeason(
  db: SQLiteDatabase,
  input: { seasonCode: string; landSizeM2: number; fromSeason: string; carry: CarrySelection }
): Promise<void> {
  const { seasonCode, landSizeM2, fromSeason, carry } = input;
  await db.withTransactionAsync(async () => {
    const { stockKg, stockPrice } = await getCarryPreview(db, fromSeason);
    const withStock = carry.stock && stockKg > 0;
    const debts = carry.debts ? await openDebts(db, fromSeason) : [];

    await db.runAsync('UPDATE seasons SET is_active = 0');
    // Harga acuan ikut dibawa supaya gabah bawaan tidak tampak rugi sebelum terjual.
    await db.runAsync(
      `INSERT INTO seasons (season_code, is_active, land_size_m2, ref_price_per_kg, opening_gkg, opening_price, opening_from)
       VALUES (?, 1, ?, ?, ?, ?, ?)`,
      [
        seasonCode,
        landSizeM2,
        withStock ? stockPrice : 0,
        withStock ? stockKg : 0,
        withStock ? stockPrice : 0,
        withStock ? fromSeason : null,
      ]
    );

    const today = toLocalDateString();
    if (carry.plots) {
      await db.runAsync(
        `INSERT INTO plots (season_code, name, land_size_m2, note, date, location_type, latitude, longitude,
           location_accuracy, polygon_coords, calculated_area, address, location_tagged_at)
         SELECT ?, name, land_size_m2, note, ?, location_type, latitude, longitude,
           location_accuracy, polygon_coords, calculated_area, address, location_tagged_at
         FROM plots WHERE season_code = ? ORDER BY id`,
        [seasonCode, today, fromSeason]
      );
    }
    for (const debt of debts) {
      await db.runAsync(
        'INSERT INTO debt_carryovers (debt_id, from_season, to_season, remaining, date) VALUES (?, ?, ?, ?, ?)',
        [debt.id, fromSeason, seasonCode, getDebtBalance(debt).remaining, today]
      );
    }
  });
}
