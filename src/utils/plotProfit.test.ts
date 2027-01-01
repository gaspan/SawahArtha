/**
 * Unit tests laba per petak
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computePlotProfits, type PlotProfitInput } from './plotProfit';

const A = { id: 1, name: 'Utara', land_size_m2: 600 };
const B = { id: 2, name: 'Selatan', land_size_m2: 400 };
const base: PlotProfitInput = { plots: [A, B], expenses: [], harvests: [], sales: [], refPrice: 5000, zakatRp: 0 };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

describe('computePlotProfits', () => {
  it('biaya tanpa petak dibagi menurut luas', () => {
    const { plots, shared } = computePlotProfits({
      ...base,
      expenses: [{ amount: 100, plot_id: 1 }, { amount: 1000, plot_id: null }],
    });
    assert.deepEqual(plots.map((p) => [p.directCost, p.sharedCost]), [[100, 600], [0, 400]]);
    assert.equal(shared.cost, 1000);
  });

  it('penjualan tanpa petak mengikuti sisa gabah tiap petak', () => {
    const { plots } = computePlotProfits({
      ...base,
      harvests: [{ gkg_weight: 300, plot_id: 1 }, { gkg_weight: 200, plot_id: 2 }],
      sales: [
        { gkg_sold: 200, total_revenue: 1_200_000, plot_id: 1 },
        { gkg_sold: 150, total_revenue: 900_000, plot_id: null },
      ],
    });
    // sisa sebelum penjualan gabungan: 100 dan 200 → 1/3 dan 2/3
    near(plots[0].soldRevenue, 1_500_000);
    near(plots[1].soldRevenue, 600_000);
    near(plots[0].unsoldValue, 250_000);
    near(plots[1].unsoldValue, 500_000);
  });

  it('petak yang belum panen tidak mendapat pendapatan atau zakat', () => {
    const { plots } = computePlotProfits({
      ...base,
      harvests: [{ gkg_weight: 1000, plot_id: 1 }],
      sales: [{ gkg_sold: 500, total_revenue: 2_500_000, plot_id: null }],
      zakatRp: 250_000,
    });
    assert.deepEqual([plots[1].revenue, plots[1].zakatRp, plots[1].costPerKg], [0, 0, 0]);
    near(plots[0].tonPerHa, 1000 * 10 / 600);
  });

  const scenarios: Record<string, Partial<PlotProfitInput>> = {
    campuran: {
      harvests: [{ gkg_weight: 700, plot_id: 1 }, { gkg_weight: 300, plot_id: null }],
      sales: [{ gkg_sold: 400, total_revenue: 2_000_000, plot_id: null }, { gkg_sold: 50, total_revenue: 300_000, plot_id: 2 }],
    },
    'petak terjual melebihi panennya': {
      harvests: [{ gkg_weight: 100, plot_id: 1 }, { gkg_weight: 400, plot_id: 2 }],
      sales: [{ gkg_sold: 250, total_revenue: 1_000_000, plot_id: 1 }],
    },
    'terjual tanpa catatan panen': { sales: [{ gkg_sold: 10, total_revenue: 50_000, plot_id: null }] },
    'petak sudah dihapus': { harvests: [{ gkg_weight: 500, plot_id: 99 }] },
    'luas kosong semua': {
      plots: [{ ...A, land_size_m2: 0 }, { ...B, land_size_m2: 0 }],
      harvests: [{ gkg_weight: 500, plot_id: null }],
    },
  };
  for (const [name, overrides] of Object.entries(scenarios)) {
    it(`jumlah laba petak = laba musim (${name})`, () => {
      const input = { ...base, expenses: [{ amount: 400_000, plot_id: null }, { amount: 70_000, plot_id: 2 }], zakatRp: 90_000, ...overrides };
      const add = (v: number[]) => v.reduce((a, b) => a + b, 0);
      const gkg = add(input.harvests.map((h) => h.gkg_weight));
      const sold = add(input.sales.map((s) => s.gkg_sold));
      const season =
        add(input.sales.map((s) => s.total_revenue)) + Math.max(0, gkg - sold) * input.refPrice - input.zakatRp - 470_000;
      near(add(computePlotProfits(input).plots.map((p) => p.profit)), season);
    });
  }

  it('tanpa petak dan petak tanpa luas', () => {
    assert.deepEqual(computePlotProfits({ ...base, plots: [] }).plots, []);
    assert.equal(computePlotProfits({ ...base, plots: [A, { ...B, land_size_m2: 0 }] }).missingArea, true);
  });
});
