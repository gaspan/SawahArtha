/**
 * PlantingService - Kalender tanam: satu baris per penanaman (per petak atau semua lahan).
 * Kegiatan yang sudah dikerjakan disimpan di jurnal (farming_activities.planting_id + task_key),
 * sehingga jurnal tetap satu-satunya catatan kegiatan.
 */
import { type SQLiteDatabase } from 'expo-sqlite';
import { toLocalDateString } from '../utils/dateUtil';
import { PLANT_TASK, parseSkipped } from '../utils/plantingSchedule';

export interface Planting {
  id: number;
  season_code: string;
  plot_id: number | null;
  variety: string;
  planting_date: string;
  /** Umur varietas sejak sebar (hari) */
  maturity_days: number;
  /** Umur bibit saat dipindah (hari); 0 = sebar langsung */
  seedling_age: number;
  /** Kunci tugas yang dilewati, dipisah koma */
  skipped_tasks: string;
}

export type PlantingInput = Pick<
  Planting,
  'plot_id' | 'variety' | 'planting_date' | 'maturity_days' | 'seedling_age'
>;

export async function getPlantings(db: SQLiteDatabase, seasonCode: string): Promise<Planting[]> {
  return db.getAllAsync<Planting>(
    'SELECT * FROM plantings WHERE season_code = ? ORDER BY planting_date DESC, id DESC',
    [seasonCode]
  );
}

/** Pastikan tanam yang sudah terjadi ada di jurnal; catatan Tanam yang sama dipakai ulang. */
async function recordPlanting(
  db: SQLiteDatabase,
  id: number,
  seasonCode: string,
  input: PlantingInput
): Promise<void> {
  if (input.planting_date > toLocalDateString()) return;
  const existing = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM farming_activities
     WHERE season_code = ? AND activity_type = 'Tanam' AND planting_id IS NULL AND date = ? AND plot_id IS ?
     ORDER BY id LIMIT 1`,
    [seasonCode, input.planting_date, input.plot_id]
  );
  if (existing) {
    await db.runAsync('UPDATE farming_activities SET planting_id = ?, task_key = ? WHERE id = ?', [
      id,
      PLANT_TASK,
      existing.id,
    ]);
    return;
  }
  await db.runAsync(
    `INSERT INTO farming_activities (season_code, activity_type, title, date, plot_id, planting_id, task_key)
     VALUES (?, 'Tanam', ?, ?, ?, ?, ?)`,
    [seasonCode, `Tanam ${input.variety}`, input.planting_date, input.plot_id, id, PLANT_TASK]
  );
}

export async function addPlanting(
  db: SQLiteDatabase,
  seasonCode: string,
  input: PlantingInput
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const res = await db.runAsync(
      `INSERT INTO plantings (season_code, plot_id, variety, planting_date, maturity_days, seedling_age)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [seasonCode, input.plot_id, input.variety, input.planting_date, input.maturity_days, input.seedling_age]
    );
    await recordPlanting(db, res.lastInsertRowId, seasonCode, input);
  });
}

export async function updatePlanting(
  db: SQLiteDatabase,
  planting: Planting,
  input: PlantingInput
): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE plantings SET plot_id = ?, variety = ?, planting_date = ?, maturity_days = ?, seedling_age = ?
       WHERE id = ?`,
      [input.plot_id, input.variety, input.planting_date, input.maturity_days, input.seedling_age, planting.id]
    );
    const linked = await db.runAsync(
      'UPDATE farming_activities SET date = ?, plot_id = ? WHERE planting_id = ? AND task_key = ?',
      [input.planting_date, input.plot_id, planting.id, PLANT_TASK]
    );
    if (linked.changes === 0) await recordPlanting(db, planting.id, planting.season_code, input);
  });
}

export async function setTaskSkipped(
  db: SQLiteDatabase,
  planting: Planting,
  taskKey: string,
  skipped: boolean
): Promise<void> {
  const keys = parseSkipped(planting.skipped_tasks).filter((k) => k !== taskKey);
  if (skipped) keys.push(taskKey);
  await db.runAsync('UPDATE plantings SET skipped_tasks = ? WHERE id = ?', [keys.join(','), planting.id]);
}

/** Jadwal dihapus; kegiatan yang sudah tercatat di jurnal tetap ada. */
export async function deletePlanting(db: SQLiteDatabase, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE farming_activities SET planting_id = NULL, task_key = NULL WHERE planting_id = ?',
      [id]
    );
    await db.runAsync('DELETE FROM plantings WHERE id = ?', [id]);
  });
}
