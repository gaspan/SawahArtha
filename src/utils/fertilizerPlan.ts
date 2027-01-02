/**
 * Anjuran pupuk padi sawah menurut luas lahan (murni — unit-testable).
 *
 * Sumber:
 * [1] Permentan 13/2022 (berlaku). Pasal 8: P rendah/sedang/tinggi = 100/75/50 kg SP-36/ha,
 *     K rendah = 100, K sedang/tinggi = 50 kg KCl/ha. Lampiran padi: paket NPK 15-10-12 + urea
 *     per kecamatan. Lampiran tidak menulis rumusnya; pola di NPK_15_10_12 dibaca dari tabelnya.
 *     Urea tunggal yang dipakai di tabel: 250, 300, atau 350 kg/ha.
 * [2] Permentan 40/2007 (sudah dicabut oleh [1]). Masih dipakai di sini untuk yang tidak diatur
 *     [1]: batas hasil panen 5 dan 6 t/ha, tabel NPK 15-15-15, dan K bila jerami dikomposkan.
 * [3] Waktu: penyuluh pusat (cybext.id): 40% urea + 50% NPK, diulang sekali, lalu sisa 20% urea
 *     hanya bila daun masih pucat. SP-36 dan KCl sekali di awal: Petunjuk Lapang PTT.
 *     Harinya mengikuti utils/plantingSchedule.ts supaya sama dengan kalender tanam.
 *
 * Perkiraan app ini, bukan angka resmi: urea untuk target selain 250 kg/ha pada NPK 15-15-15,
 * potongan KCl jerami pada paket NPK, dan seluruh paket "NPK lain".
 */

export type SoilLevel = 'rendah' | 'sedang' | 'tinggi';
export type YieldTarget = 'rendah' | 'sedang' | 'tinggi';
export type PackageKey = 'npk_15_10_12' | 'npk_15_15_15' | 'npk_lain' | 'tunggal';
export type StageKey = 'pupuk_dasar' | 'pupuk_susulan_1' | 'pupuk_susulan_2';

export const M2_PER_HA = 10_000;
/** Pupuk organik minimal per musim, kg/ha (Permentan 13/2022 pasal 3) */
export const ORGANIC_PER_HA = 2000;

export const YIELD_TARGETS: { key: YieldTarget; label: string; urea: number }[] = [
  { key: 'rendah', label: 'Di bawah 5 ton', urea: 250 },
  { key: 'sedang', label: '5 sampai 6 ton', urea: 300 },
  { key: 'tinggi', label: 'Di atas 6 ton', urea: 350 },
];

export const PACKAGES: { key: PackageKey; label: string }[] = [
  { key: 'npk_15_10_12', label: 'NPK 15-10-12 + Urea' },
  { key: 'npk_15_15_15', label: 'NPK 15-15-15 + Urea' },
  { key: 'npk_lain', label: 'NPK lain + Urea' },
  { key: 'tunggal', label: 'Urea + SP-36 + KCl' },
];

const SP36: Record<SoilLevel, number> = { rendah: 100, sedang: 75, tinggi: 50 };
const KCL: Record<SoilLevel, number> = { rendah: 100, sedang: 50, tinggi: 50 };
const STRAW_KCL = 50;

/** kg NPK/ha, dan urea yang sudah tergantikan oleh N di dalamnya */
const NPK_15_10_12: Record<SoilLevel, { npk: number; ureaReplaced: number }> = {
  rendah: { npk: 375, ureaReplaced: 125 },
  sedang: { npk: 300, ureaReplaced: 100 },
  tinggi: { npk: 250, ureaReplaced: 75 },
};

/** Tabel 6 Permentan 40/2007, dibuat untuk urea tunggal 250 kg/ha */
const NPK_15_15_15_BASE_UREA = 250;
const NPK_15_15_15: Record<SoilLevel, { npk: number; urea: number; kcl: Record<SoilLevel, number> }> = {
  rendah: { npk: 250, urea: 150, kcl: { rendah: 50, sedang: 0, tinggi: 0 } },
  sedang: { npk: 200, urea: 175, kcl: { rendah: 50, sedang: 0, tinggi: 0 } },
  tinggi: { npk: 150, urea: 200, kcl: { rendah: 75, sedang: 25, tinggi: 25 } },
};

/** Kadar hara pupuk tunggal */
const N_UREA = 0.46;
const P_SP36 = 0.36;
const K_KCL = 0.6;

export interface NpkFormula {
  n: number;
  p: number;
  k: number;
}

export interface FertilizerInput {
  areaM2: number;
  target: YieldTarget;
  soilP: SoilLevel;
  soilK: SoilLevel;
  /** Jerami musim lalu dikomposkan dan dikembalikan ke sawah */
  straw: boolean;
  pack: PackageKey;
  /** Wajib untuk 'npk_lain' */
  formula?: NpkFormula;
}

export interface FertilizerAmount {
  name: string;
  kg: number;
}

export interface FertilizerStage {
  key: StageKey;
  days: [number, number];
  items: FertilizerAmount[];
  /** Hanya diberikan bila daun masih pucat */
  onlyIfPale: boolean;
}

export interface FertilizerPlan {
  /** kg per hektar semusim */
  perHa: FertilizerAmount[];
  /** kg untuk luas yang diisi; sama dengan jumlah semua tahap */
  totals: FertilizerAmount[];
  stages: FertilizerStage[];
}

/** Angka di karung, mis. 16-16-16. Kadar semuanya tidak mungkin lebih dari 100%. */
export function isValidFormula(f: NpkFormula | undefined): f is NpkFormula {
  if (!f) return false;
  const parts = [f.n, f.p, f.k];
  return parts.every((v) => Number.isFinite(v) && v >= 0) && f.n > 0 && f.p > 0 && f.n + f.p + f.k <= 100;
}

const to5 = (kg: number): number => Math.max(0, Math.round(kg / 5) * 5);

function dosePerHa(input: FertilizerInput): { npkName: string; npk: number; urea: number; sp36: number; kcl: number } | null {
  const { soilP, soilK, straw, pack } = input;
  const urea = YIELD_TARGETS.find((t) => t.key === input.target)!.urea;
  const lessStraw = (kcl: number) => Math.max(0, kcl - (straw ? STRAW_KCL : 0));

  switch (pack) {
    case 'npk_15_10_12': {
      const row = NPK_15_10_12[soilP];
      return { npkName: 'NPK 15-10-12', npk: row.npk, urea: urea - row.ureaReplaced, sp36: 0, kcl: 0 };
    }
    case 'npk_15_15_15': {
      const row = NPK_15_15_15[soilP];
      return {
        npkName: 'NPK 15-15-15',
        npk: row.npk,
        urea: row.urea + urea - NPK_15_15_15_BASE_UREA,
        sp36: 0,
        kcl: lessStraw(row.kcl[soilK]),
      };
    }
    case 'npk_lain': {
      if (!isValidFormula(input.formula)) return null;
      const { n, p, k } = input.formula;
      const need = { n: urea * N_UREA, p: SP36[soilP] * P_SP36, k: lessStraw(KCL[soilK]) * K_KCL };
      // N dan P tidak boleh berlebih; kekurangannya ditambah pupuk tunggal.
      const npk = Math.floor(Math.min(need.n / (n / 100), need.p / (p / 100)) / 5) * 5;
      return {
        npkName: `NPK ${[n, p, k].map((v) => String(v).replace('.', ',')).join('-')}`,
        npk,
        urea: to5((need.n - (npk * n) / 100) / N_UREA),
        sp36: to5((need.p - (npk * p) / 100) / P_SP36),
        kcl: to5((need.k - (npk * k) / 100) / K_KCL),
      };
    }
    case 'tunggal':
      return { npkName: '', npk: 0, urea, sp36: SP36[soilP], kcl: lessStraw(KCL[soilK]) };
  }
}

/** Dibulatkan ke angka yang bisa ditimbang: 0,1 kg, lalu 0,5 kg, lalu 1 kg. */
export function roundKg(kg: number): number {
  const step = kg < 10 ? 10 : kg < 50 ? 2 : 1;
  return Math.round(kg * step) / step;
}

/** Null bila luas atau rumus NPK belum benar. */
export function buildFertilizerPlan(input: FertilizerInput): FertilizerPlan | null {
  if (!(input.areaM2 > 0) || !Number.isFinite(input.areaM2)) return null;
  const dose = dosePerHa(input);
  if (!dose) return null;

  const ha = input.areaM2 / M2_PER_HA;
  const list = (items: [string, number][]): FertilizerAmount[] =>
    items.filter(([, kg]) => kg > 0).map(([name, kg]) => ({ name, kg }));
  const portion = (share: { npk: number; urea: number; once: number }) =>
    list([
      [dose.npkName, roundKg(dose.npk * share.npk * ha)],
      ['Urea', roundKg(dose.urea * share.urea * ha)],
      ['SP-36', roundKg(dose.sp36 * share.once * ha)],
      ['KCl', roundKg(dose.kcl * share.once * ha)],
    ]);

  const stages: FertilizerStage[] = [
    { key: 'pupuk_dasar', days: [7, 10], items: portion({ npk: 0.5, urea: 0.4, once: 1 }), onlyIfPale: false },
    { key: 'pupuk_susulan_1', days: [25, 28], items: portion({ npk: 0.5, urea: 0.4, once: 0 }), onlyIfPale: false },
    { key: 'pupuk_susulan_2', days: [38, 45], items: portion({ npk: 0, urea: 0.2, once: 0 }), onlyIfPale: true },
  ];

  const sums = new Map<string, number>();
  for (const item of stages.flatMap((s) => s.items)) sums.set(item.name, (sums.get(item.name) ?? 0) + item.kg);

  return {
    perHa: list([[dose.npkName, dose.npk], ['Urea', dose.urea], ['SP-36', dose.sp36], ['KCl', dose.kcl]]),
    totals: [...sums].map(([name, kg]) => ({ name, kg: Math.round(kg * 10) / 10 })),
    stages,
  };
}

/** Pilihan terakhir pengguna, disimpan sebagai JSON di tabel settings. null = belum tahu. */
export interface FertilizerPrefs {
  target: YieldTarget;
  soilP: SoilLevel | null;
  soilK: SoilLevel | null;
  straw: boolean;
  pack: PackageKey;
  formula: string;
}

export const DEFAULT_PREFS: FertilizerPrefs = {
  target: 'sedang', soilP: null, soilK: null, straw: false, pack: 'npk_15_10_12', formula: '16-16-16',
};

const LEVELS: readonly unknown[] = ['rendah', 'sedang', 'tinggi'];

/** Isi yang rusak atau tidak dikenal kembali ke pilihan awal. */
export function parsePrefs(value: string | null): FertilizerPrefs {
  let raw: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(value ?? '{}');
    if (parsed && typeof parsed === 'object') raw = parsed;
  } catch {
    // pakai pilihan awal
  }
  const level = (v: unknown) => (LEVELS.includes(v) ? (v as SoilLevel) : null);
  return {
    target: (level(raw.target) as YieldTarget | null) ?? DEFAULT_PREFS.target,
    soilP: level(raw.soilP),
    soilK: level(raw.soilK),
    straw: raw.straw === true,
    pack: PACKAGES.find((p) => p.key === raw.pack)?.key ?? DEFAULT_PREFS.pack,
    formula: typeof raw.formula === 'string' ? raw.formula.slice(0, 20) : DEFAULT_PREFS.formula,
  };
}

/** "16-16-16" atau "15,5 - 10 - 12" menjadi angka; undefined bila tidak lengkap. */
export function parseFormula(text: string): NpkFormula | undefined {
  const parts = text.split('-').map((s) => s.trim().replace(',', '.'));
  if (parts.length !== 3 || parts.some((s) => s === '')) return undefined;
  const [n, p, k] = parts.map(Number);
  const formula = { n, p, k };
  return isValidFormula(formula) ? formula : undefined;
}
