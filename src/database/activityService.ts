/**
 * ActivityService - Jurnal kegiatan tani
 * Tanam / Pupuk / Semprot / Panen / Lainnya, dengan tanggal & plot opsional.
 */
import { type SQLiteDatabase } from 'expo-sqlite';
import { PLANT_TASK } from '../utils/plantingSchedule';

export const ACTIVITY_TYPES = [
  'Tanam',
  'Pupuk',
  'Semprot',
  'Panen',
  'Lainnya',
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface FarmingActivity {
  id: number;
  season_code: string;
  activity_type: ActivityType;
  title: string;
  date: string;
  plot_id: number | null;
  note: string | null;
  /** Terisi bila kegiatan ini menyelesaikan jadwal di kalender tanam */
  planting_id: number | null;
  task_key: string | null;
}

export interface ActivityInput {
  activityType: ActivityType;
  title: string;
  date: string;
  plotId?: number | null;
  note?: string;
  /** Jadwal kalender tanam yang diselesaikan; hanya dipakai saat menambah. */
  task?: { plantingId: number; key: string };
}

export async function getActivities(
  db: SQLiteDatabase,
  seasonCode: string,
  activityType?: ActivityType
): Promise<FarmingActivity[]> {
  if (activityType) {
    return db.getAllAsync<FarmingActivity>(
      'SELECT * FROM farming_activities WHERE season_code = ? AND activity_type = ? ORDER BY date DESC, id DESC',
      [seasonCode, activityType]
    );
  }
  return db.getAllAsync<FarmingActivity>(
    'SELECT * FROM farming_activities WHERE season_code = ? ORDER BY date DESC, id DESC',
    [seasonCode]
  );
}

export async function addActivity(
  db: SQLiteDatabase,
  seasonCode: string,
  input: ActivityInput
): Promise<void> {
  await db.runAsync(
    'INSERT INTO farming_activities (season_code, activity_type, title, date, plot_id, note, planting_id, task_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      seasonCode,
      input.activityType,
      input.title,
      input.date,
      input.plotId ?? null,
      input.note ?? null,
      input.task?.plantingId ?? null,
      input.task?.key ?? null,
    ]
  );
  if (input.task?.key === PLANT_TASK) {
    await syncPlantingDate(db, input.task.plantingId, input.date);
  }
}

/** Tanggal tanam di jurnal adalah tanggal sebenarnya, jadi seluruh jadwal mengikutinya. */
async function syncPlantingDate(db: SQLiteDatabase, plantingId: number, date: string): Promise<void> {
  await db.runAsync('UPDATE plantings SET planting_date = ? WHERE id = ?', [date, plantingId]);
}

export async function updateActivity(
  db: SQLiteDatabase,
  id: number,
  input: ActivityInput
): Promise<void> {
  await db.runAsync(
    'UPDATE farming_activities SET activity_type = ?, title = ?, date = ?, plot_id = ?, note = ? WHERE id = ?',
    [input.activityType, input.title, input.date, input.plotId ?? null, input.note ?? null, id]
  );
  const row = await db.getFirstAsync<{ planting_id: number | null; task_key: string | null }>(
    'SELECT planting_id, task_key FROM farming_activities WHERE id = ?',
    [id]
  );
  if (row?.planting_id && row.task_key === PLANT_TASK) {
    await syncPlantingDate(db, row.planting_id, input.date);
  }
}

export async function deleteActivity(
  db: SQLiteDatabase,
  id: number
): Promise<void> {
  await db.runAsync('DELETE FROM farming_activities WHERE id = ?', [id]);
}
