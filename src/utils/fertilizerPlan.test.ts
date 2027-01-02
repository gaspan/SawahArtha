/**
 * Tes anjuran pupuk: angka tabel resmi, skala luas, pembagian tahap, dan pilihan tersimpan.
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PREFS, YIELD_TARGETS, buildFertilizerPlan, parseFormula, parsePrefs, roundKg,
  type FertilizerInput, type SoilLevel, type YieldTarget,
} from './fertilizerPlan';
import { buildSchedule } from './plantingSchedule';

const input = (more: Partial<FertilizerInput> = {}): FertilizerInput => ({
  areaM2: 10_000, target: 'rendah', soilP: 'sedang', soilK: 'sedang', straw: false, pack: 'npk_15_10_12', ...more,
});
const perHa = (more: Partial<FertilizerInput>) =>
  Object.fromEntries(buildFertilizerPlan(input(more))!.perHa.map((i) => [i.name, i.kg]));
const LEVELS: SoilLevel[] = ['rendah', 'sedang', 'tinggi'];

describe('dosis per hektar', () => {
  it('NPK 15-10-12 sama dengan baris lampiran Permentan 13/2022', () => {
    // [urea tunggal, status P, NPK, urea] dari tabel padi
    const rows: [YieldTarget, SoilLevel, number, number][] = [
      ['rendah', 'sedang', 300, 150], // Teupah Selatan
      ['rendah', 'tinggi', 250, 175], // Teupah Barat
      ['rendah', 'rendah', 375, 125], // Simeulue Cut
      ['sedang', 'tinggi', 250, 225], // Sungai Raya
      ['sedang', 'sedang', 300, 200], // Timang Gajah
      ['tinggi', 'tinggi', 250, 275], // Titeue
      ['tinggi', 'sedang', 300, 250], // Samatiga
    ];
    for (const [target, soilP, npk, urea] of rows) {
      assert.deepEqual(perHa({ target, soilP }), { 'NPK 15-10-12': npk, Urea: urea });
    }
  });

  it('pupuk tunggal mengikuti pasal 8, dan kompos jerami mengurangi KCl', () => {
    assert.deepEqual(perHa({ pack: 'tunggal', soilP: 'rendah', soilK: 'rendah' }), { Urea: 250, 'SP-36': 100, KCl: 100 });
    assert.deepEqual(perHa({ pack: 'tunggal', soilP: 'tinggi', soilK: 'tinggi' }), { Urea: 250, 'SP-36': 50, KCl: 50 });
    assert.deepEqual(perHa({ pack: 'tunggal', soilK: 'rendah', straw: true }), { Urea: 250, 'SP-36': 75, KCl: 50 });
    assert.deepEqual(perHa({ pack: 'tunggal', straw: true }), { Urea: 250, 'SP-36': 75 });
  });

  it('NPK 15-15-15 sama dengan tabel 6 Permentan 40/2007', () => {
    const table: Record<SoilLevel, [number, number, number[]]> = {
      rendah: [250, 150, [50, 0, 0]], sedang: [200, 175, [50, 0, 0]], tinggi: [150, 200, [75, 25, 25]],
    };
    for (const soilP of LEVELS) {
      LEVELS.forEach((soilK, i) => {
        const [npk, urea, kcl] = table[soilP];
        const got = perHa({ pack: 'npk_15_15_15', soilP, soilK });
        assert.deepEqual([got['NPK 15-15-15'], got.Urea, got.KCl ?? 0], [npk, urea, kcl[i]]);
      });
    }
  });

  it('NPK lain: N dan P tidak melebihi kebutuhan, kekurangannya ditambah pupuk tunggal', () => {
    for (const text of ['16-16-16', '30-6-8', '20-10-10', '12-12-17', '15-10-12']) {
      for (const target of YIELD_TARGETS) for (const soilP of LEVELS) for (const soilK of LEVELS) {
        const formula = parseFormula(text)!;
        const got = perHa({ pack: 'npk_lain', formula, target: target.key, soilP, soilK });
        const npk = got[`NPK ${text}`];
        const n = (npk * formula.n) / 100 + (got.Urea ?? 0) * 0.46;
        const p = (npk * formula.p) / 100 + (got['SP-36'] ?? 0) * 0.36;
        assert.ok(Math.abs(n - target.urea * 0.46) < 2, `${text} N ${n}`);
        assert.ok(Math.abs(p - { rendah: 36, sedang: 27, tinggi: 18 }[soilP]) < 2, `${text} P ${p}`);
      }
    }
  });
});

describe('menurut luas lahan', () => {
  it('1.400 m² dengan NPK 15-10-12', () => {
    const plan = buildFertilizerPlan(input({ areaM2: 1400, target: 'sedang' }))!;
    assert.deepEqual(plan.stages.map((s) => s.items), [
      [{ name: 'NPK 15-10-12', kg: 21 }, { name: 'Urea', kg: 11 }],
      [{ name: 'NPK 15-10-12', kg: 21 }, { name: 'Urea', kg: 11 }],
      [{ name: 'Urea', kg: 5.6 }],
    ]);
    assert.deepEqual(plan.totals, [{ name: 'NPK 15-10-12', kg: 42 }, { name: 'Urea', kg: 27.6 }]);
  });

  it('jumlah semua tahap sama dengan total dan dekat dengan dosis per hektar', () => {
    for (const areaM2 of [100, 350, 1400, 2500, 7000, 10_000, 33_333]) {
      for (const pack of ['npk_15_10_12', 'npk_15_15_15', 'tunggal'] as const) {
        const plan = buildFertilizerPlan(input({ areaM2, pack, soilK: 'rendah' }))!;
        for (const { name, kg } of plan.perHa) {
          const total = plan.totals.find((t) => t.name === name)!.kg;
          const exact = (kg * areaM2) / 10_000;
          assert.ok(Math.abs(total - exact) <= Math.max(0.15, exact * 0.04), `${areaM2} ${name} ${total} vs ${exact}`);
        }
      }
    }
  });

  it('luas kosong, nol, atau rumus salah: tidak ada anjuran', () => {
    for (const areaM2 of [0, -5, NaN, Infinity]) assert.equal(buildFertilizerPlan(input({ areaM2 })), null);
    assert.equal(buildFertilizerPlan(input({ pack: 'npk_lain' })), null);
  });

  it('pembulatan bisa ditimbang', () => {
    assert.deepEqual([0.04, 4.26, 11.2, 49.9, 87.4].map(roundKg), [0, 4.3, 11, 50, 87]);
  });
});

it('tahapnya sama dengan jadwal pupuk di kalender tanam', () => {
  const tasks = buildSchedule(
    { id: 1, planting_date: '2027-01-01', maturity_days: 120, seedling_age: 21, skipped_tasks: '' }, [], '2027-01-01'
  );
  for (const stage of buildFertilizerPlan(input())!.stages) {
    const task = tasks.find((t) => t.key === stage.key)!;
    assert.deepEqual([task.startDay, task.endDay], stage.days);
  }
});

it('rumus NPK dari karung', () => {
  assert.deepEqual(parseFormula('16-16-16'), { n: 16, p: 16, k: 16 });
  assert.deepEqual(parseFormula(' 15,5 - 10 - 0 '), { n: 15.5, p: 10, k: 0 });
  for (const bad of ['', '16-16', '16--16', 'a-b-c', '50-40-20', '0-0-60', '16-16-16-5']) assert.equal(parseFormula(bad), undefined, bad);
});

it('pilihan tersimpan dibaca kembali; isi rusak memakai pilihan awal', () => {
  const prefs = { ...DEFAULT_PREFS, soilP: 'rendah' as const, straw: true, pack: 'tunggal' as const };
  assert.deepEqual(parsePrefs(JSON.stringify(prefs)), prefs);
  for (const bad of [null, '', 'bukan json', 'null', '[]', '{"target":"x","pack":9,"soilP":1,"formula":5}']) {
    assert.deepEqual(parsePrefs(bad), DEFAULT_PREFS);
  }
});
