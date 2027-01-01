/**
 * Jadwal tanam padi (murni, tanpa import runtime expo/react-native — unit-testable).
 *
 * Acuan waktu (HST = hari setelah tanam), sistem tanam pindah:
 * - Petunjuk Lapang PTT Padi Sawah (Badan Litbang Pertanian): bibit 15-21 hari; pupuk pertama
 *   (N + seluruh P) 7-10 HST; cek warna daun/urea susulan mulai 25-28 HST sampai primordia,
 *   paling lambat 50 HST; penyiangan 10-15 HST lalu diulang 10-25 hari kemudian;
 *   sawah dikeringkan 10 hari sebelum panen.
 * - Pedoman Umum PTT Padi Sawah 2009: pestisida hanya bila serangan mencapai ambang tindakan,
 *   jadi jadwalnya "cek hama", bukan jadwal semprot tetap. Hari ceknya pilihan aplikasi ini.
 */
import { addDays, daysBetween } from './dateUtil';
import type { ActivityType } from '../database/activityService';

/** Umur sejak sebar (hari), nilai tengah dari buku Deskripsi Varietas BPTP Jabar/Jateng. */
export const VARIETIES: { name: string; maturityDays: number }[] = [
  { name: 'Ciherang', maturityDays: 120 }, // 116-125
  { name: 'Mekongga', maturityDays: 120 }, // 116-125
  { name: 'Cigeulis', maturityDays: 120 }, // 115-125
  { name: 'IR64', maturityDays: 115 },
  { name: 'Situ Bagendit', maturityDays: 115 }, // 110-120
  { name: 'Inpari 30', maturityDays: 111 },
];

export const DEFAULT_SEEDLING_AGE = 21;
export const MATURITY_RANGE = { min: 80, max: 180 };
export const SEEDLING_AGE_RANGE = { min: 0, max: 40 };
const DRAIN_DAYS_BEFORE_HARVEST = 10;

export const PLANT_TASK = 'tanam';
export const HARVEST_TASK = 'panen';

export interface PlantingForSchedule {
  id: number;
  planting_date: string;
  maturity_days: number;
  seedling_age: number;
  skipped_tasks: string;
}

export interface RecordedTask {
  planting_id: number | null;
  task_key: string | null;
  date: string;
}

export type TaskStatus = 'done' | 'skipped' | 'late' | 'due' | 'upcoming';

export interface ScheduledTask {
  key: string;
  type: ActivityType;
  title: string;
  hint: string;
  /** Hari setelah tanam */
  startDay: number;
  endDay: number;
  startDate: string;
  endDate: string;
  status: TaskStatus;
  /** Tanggal di jurnal bila sudah dicatat */
  doneDate: string | null;
}

interface TaskTemplate {
  key: string;
  type: ActivityType;
  title: string;
  hint: string;
  days: [number, number];
}

const CARE_TASKS: TaskTemplate[] = [
  { key: 'pupuk_dasar', type: 'Pupuk', title: 'Pupuk dasar', hint: 'Urea pertama dan seluruh pupuk P.', days: [7, 10] },
  { key: 'siang_1', type: 'Lainnya', title: 'Penyiangan pertama', hint: 'Saat tanah macak-macak dan gulma masih muda.', days: [10, 15] },
  { key: 'hama_1', type: 'Semprot', title: 'Cek hama pertama', hint: 'Semprot hanya bila serangan sudah merugikan.', days: [18, 21] },
  { key: 'pupuk_susulan_1', type: 'Pupuk', title: 'Pupuk susulan 1', hint: 'Cek warna daun dulu; beri urea bila pucat.', days: [25, 28] },
  { key: 'siang_2', type: 'Lainnya', title: 'Penyiangan kedua', hint: 'Bila gulma tumbuh lagi.', days: [28, 35] },
  { key: 'pupuk_susulan_2', type: 'Pupuk', title: 'Pupuk susulan 2', hint: 'Menjelang bunting. Jangan lewat 50 hari setelah tanam.', days: [38, 45] },
  { key: 'hama_2', type: 'Semprot', title: 'Cek hama kedua', hint: 'Semprot hanya bila serangan sudah merugikan.', days: [45, 50] },
  { key: 'hama_3', type: 'Semprot', title: 'Cek hama ketiga', hint: 'Semprot hanya bila serangan sudah merugikan.', days: [65, 70] },
];

/** Umur varietas dihitung sejak sebar, jadi dikurangi umur bibit saat dipindah. */
export function harvestDay(p: Pick<PlantingForSchedule, 'maturity_days' | 'seedling_age'>): number {
  return p.maturity_days - p.seedling_age;
}

export function estimateHarvestDate(
  p: Pick<PlantingForSchedule, 'planting_date' | 'maturity_days' | 'seedling_age'>
): string {
  return addDays(p.planting_date, harvestDay(p));
}

export function parseSkipped(value: string | null | undefined): string[] {
  return (value ?? '').split(',').filter(Boolean);
}

export function buildSchedule(
  planting: PlantingForSchedule,
  records: RecordedTask[],
  today: string
): ScheduledTask[] {
  const harvest = harvestDay(planting);
  const drain = harvest - DRAIN_DAYS_BEFORE_HARVEST;
  const templates: TaskTemplate[] = [
    { key: PLANT_TASK, type: 'Tanam', title: 'Tanam', hint: 'Jadwal lain dihitung dari tanggal ini.', days: [0, 0] },
    ...CARE_TASKS.filter((t) => t.days[1] < drain),
    { key: 'keringkan', type: 'Lainnya', title: 'Keringkan sawah', hint: 'Sekitar 10 hari sebelum panen.', days: [drain, drain + 2] },
    { key: HARVEST_TASK, type: 'Panen', title: 'Perkiraan panen', hint: 'Panen bila 90–95% bulir sudah menguning.', days: [harvest - 3, harvest + 3] },
  ];

  const done = new Map<string, string>();
  for (const r of records) {
    if (r.planting_id === planting.id && r.task_key) done.set(r.task_key, r.date);
  }
  const skipped = parseSkipped(planting.skipped_tasks);
  const harvested = done.has(HARVEST_TASK);

  return templates.map(({ days: [startDay, endDay], ...t }) => {
    const startDate = addDays(planting.planting_date, startDay);
    const endDate = addDays(planting.planting_date, endDay);
    let status: TaskStatus;
    if (done.has(t.key)) status = 'done';
    else if (harvested || skipped.includes(t.key)) status = 'skipped';
    else if (today > endDate) status = 'late';
    else if (today >= startDate) status = 'due';
    else status = 'upcoming';
    return { ...t, startDay, endDay, startDate, endDate, status, doneDate: done.get(t.key) ?? null };
  });
}

/** "Hari ke-12 setelah tanam", atau hitung mundur bila belum ditanam. */
export function describePlantAge(plantingDate: string, today: string): string {
  const days = daysBetween(plantingDate, today);
  if (days < 0) return `Tanam ${-days} hari lagi`;
  if (days === 0) return 'Ditanam hari ini';
  return `${days} hari setelah tanam`;
}
