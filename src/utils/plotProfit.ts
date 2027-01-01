/**
 * Laba per petak (murni, tanpa import runtime expo/react-native — unit-testable).
 *
 * Catatan tanpa petak ("Semua") dibagi ke petak, supaya jumlah laba semua petak
 * selalu sama dengan laba bersih musim di Dashboard:
 * - biaya dan panen: menurut luas petak;
 * - penjualan dan sisa gabah: menurut gabah petak yang belum terjual lewat catatan per petak;
 * - zakat: menurut hasil panen (GKG).
 *
 * Gabah bawaan musim lalu berdiri sendiri (`opening`), bukan hasil petak musim ini.
 * Penjualan tanpa petak menghabiskan gabah bawaan dulu, baru gabah panen.
 */
import type { SeasonCarry } from './seasonStock';

export interface PlotProfitInput {
  plots: { id: number; name: string; land_size_m2: number }[];
  expenses: { amount: number; plot_id: number | null }[];
  harvests: { gkg_weight: number; plot_id: number | null }[];
  sales: { gkg_sold: number; total_revenue: number; plot_id: number | null; date?: string }[];
  /** Harga taksiran gabah yang belum terjual */
  refPrice: number;
  /** Zakat satu musim (Rp) */
  zakatRp: number;
  carry?: SeasonCarry;
}

export interface OpeningGrainProfit {
  gkg: number;
  soldRevenue: number;
  unsoldValue: number;
  /** Nilai gabah saat dibawa dari musim lalu */
  cost: number;
  profit: number;
}

export interface PlotProfit {
  id: number;
  name: string;
  areaM2: number;
  /** Hasil panen GKG, termasuk bagian dari panen tanpa petak */
  gkg: number;
  soldRevenue: number;
  /** Taksiran nilai gabah yang belum terjual */
  unsoldValue: number;
  revenue: number;
  directCost: number;
  sharedCost: number;
  totalCost: number;
  zakatRp: number;
  profit: number;
  /** 0 bila luas belum diisi */
  profitPerM2: number;
  tonPerHa: number;
  /** 0 bila belum ada panen */
  costPerKg: number;
}

export interface PlotProfitReport {
  plots: PlotProfit[];
  /** Gabah bawaan musim lalu; null bila tidak ada */
  opening: OpeningGrainProfit | null;
  /** Yang dicatat tanpa petak dan karena itu dibagi */
  shared: { cost: number; gkg: number; revenue: number };
  /** Ada petak tanpa luas, sehingga tidak kebagian biaya bersama */
  missingArea: boolean;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Pembagian proporsional; memakai bobot pertama yang tidak nol semua, terakhir dibagi rata. */
function shares(count: number, ...candidates: number[][]): number[] {
  for (const weights of candidates) {
    const total = sum(weights);
    if (total > 0) return weights.map((w) => w / total);
  }
  return Array(count).fill(1 / count);
}

export function computePlotProfits(input: PlotProfitInput): PlotProfitReport {
  const { plots, refPrice, zakatRp } = input;
  const n = plots.length;
  const indexOf = new Map(plots.map((p, i) => [p.id, i]));

  /** Jumlah per petak; petak yang sudah dihapus dihitung sebagai tanpa petak. */
  const group = <T extends { plot_id: number | null }>(rows: T[], value: (row: T) => number) => {
    const own: number[] = Array(n).fill(0);
    let shared = 0;
    for (const row of rows) {
      const i = row.plot_id == null ? undefined : indexOf.get(row.plot_id);
      if (i === undefined) shared += value(row);
      else own[i] += value(row);
    }
    return { own, shared };
  };

  const cost = group(input.expenses, (e) => e.amount);
  const harvest = group(input.harvests, (h) => h.gkg_weight);
  const soldKg = group(input.sales, (s) => s.gkg_sold);
  const soldRp = group(input.sales, (s) => s.total_revenue);

  const openingGkg = input.carry?.openingGkg ?? 0;
  let openingLeft = openingGkg;
  let openingSoldRevenue = 0;
  const looseSales = input.sales
    .filter((s) => s.plot_id == null || !indexOf.has(s.plot_id))
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  for (const sale of looseSales) {
    const kg = Math.min(openingLeft, sale.gkg_sold);
    if (kg <= 0) continue;
    const revenue = (sale.total_revenue * kg) / sale.gkg_sold;
    openingLeft -= kg;
    openingSoldRevenue += revenue;
    soldKg.shared -= kg;
    soldRp.shared -= revenue;
  }

  // Sisa stok sebelum sebagian dibawa ke musim berikutnya, dan nilainya
  const stockLeft = Math.max(
    0,
    openingLeft + sum(harvest.own) + harvest.shared - sum(soldKg.own) - soldKg.shared
  );
  const stockValue =
    (input.carry?.carriedOutValue ?? 0) +
    Math.max(0, stockLeft - (input.carry?.carriedOutGkg ?? 0)) * refPrice;
  const openingUnsoldValue = stockLeft > 0 ? (stockValue * Math.min(openingLeft, stockLeft)) / stockLeft : 0;
  const openingCost = openingGkg * (input.carry?.openingPrice ?? 0);
  const opening: OpeningGrainProfit | null =
    openingGkg > 0
      ? {
          gkg: openingGkg,
          soldRevenue: openingSoldRevenue,
          unsoldValue: openingUnsoldValue,
          cost: openingCost,
          profit: openingSoldRevenue + openingUnsoldValue - openingCost,
        }
      : null;

  const shared = { cost: cost.shared, gkg: harvest.shared, revenue: soldRp.shared };
  if (n === 0) return { plots: [], opening, shared, missingArea: false };

  const areas = plots.map((p) => Math.max(0, p.land_size_m2 || 0));
  const byArea = shares(n, areas);
  const gkg = harvest.own.map((kg, i) => kg + harvest.shared * byArea[i]);
  const byHarvest = shares(n, gkg, areas);
  const byStock = shares(n, gkg.map((kg, i) => Math.max(0, kg - soldKg.own[i])), gkg, areas);

  const totalUnsoldValue = stockValue - openingUnsoldValue;

  return {
    opening,
    shared,
    missingArea: areas.some((a) => a === 0),
    plots: plots.map((p, i) => {
      const soldRevenue = soldRp.own[i] + soldRp.shared * byStock[i];
      const unsoldValue = totalUnsoldValue * byStock[i];
      const revenue = soldRevenue + unsoldValue;
      const directCost = cost.own[i];
      const sharedCost = cost.shared * byArea[i];
      const totalCost = directCost + sharedCost;
      const zakat = zakatRp * byHarvest[i];
      const profit = revenue - zakat - totalCost;
      return {
        id: p.id,
        name: p.name,
        areaM2: areas[i],
        gkg: gkg[i],
        soldRevenue,
        unsoldValue,
        revenue,
        directCost,
        sharedCost,
        totalCost,
        zakatRp: zakat,
        profit,
        profitPerM2: areas[i] > 0 ? profit / areas[i] : 0,
        tonPerHa: areas[i] > 0 ? (gkg[i] * 10) / areas[i] : 0,
        costPerKg: gkg[i] > 0 ? totalCost / gkg[i] : 0,
      };
    }),
  };
}
