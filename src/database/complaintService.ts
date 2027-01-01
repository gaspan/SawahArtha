/**
 * ComplaintService - Keluhan tanaman: gejala, foto, dugaan masalah, dan cek ulang.
 */
import { type SQLiteDatabase } from 'expo-sqlite';
import type { Planting } from './plantingService';

export type ComplaintStatus = 'baru' | 'ditangani' | 'selesai';

/** Jarak cek ulang: hama diamati tiap 3-7 hari (buku saku WBC, BPTP Jambi 2011). */
export const RECHECK_DAYS = { afterTreatment: 5, watch: 3 };

interface ComplaintRow {
  id: number;
  season_code: string;
  plot_id: number | null;
  date: string;
  /** Kunci gejala dipisah koma */
  symptoms: string;
  note: string | null;
  /** Masalah yang dipilih pengguna; null = belum dipilih */
  problem_key: string | null;
  status: ComplaintStatus;
  recheck_date: string | null;
}

export interface Complaint extends Omit<ComplaintRow, 'symptoms'> {
  symptoms: string[];
  photos: string[];
}

export interface ComplaintInput {
  plotId: number | null;
  date: string;
  symptoms: string[];
  note: string | null;
  photos: string[];
}

export async function getComplaints(db: SQLiteDatabase, seasonCode: string): Promise<Complaint[]> {
  const rows = await db.getAllAsync<ComplaintRow>(
    `SELECT * FROM complaints WHERE season_code = ?
     ORDER BY status = 'selesai', date DESC, id DESC`,
    [seasonCode]
  );
  const photos = await db.getAllAsync<{ complaint_id: number; image_uri: string }>(
    `SELECT complaint_id, image_uri FROM complaint_photos
     WHERE complaint_id IN (SELECT id FROM complaints WHERE season_code = ?) ORDER BY id`,
    [seasonCode]
  );
  return rows.map((row) => ({
    ...row,
    symptoms: row.symptoms.split(',').filter(Boolean),
    photos: photos.filter((p) => p.complaint_id === row.id).map((p) => p.image_uri),
  }));
}

/** Tambah keluhan, atau ubah isinya bila `id` diberikan. Mengembalikan id keluhan. */
export async function saveComplaint(
  db: SQLiteDatabase,
  seasonCode: string,
  input: ComplaintInput,
  id?: number
): Promise<number> {
  let complaintId = id ?? 0;
  const values = [input.plotId, input.date, input.symptoms.join(','), input.note];
  await db.withTransactionAsync(async () => {
    if (id === undefined) {
      const res = await db.runAsync(
        'INSERT INTO complaints (plot_id, date, symptoms, note, season_code) VALUES (?, ?, ?, ?, ?)',
        [...values, seasonCode]
      );
      complaintId = res.lastInsertRowId;
    } else {
      await db.runAsync('UPDATE complaints SET plot_id = ?, date = ?, symptoms = ?, note = ? WHERE id = ?', [
        ...values,
        id,
      ]);
    }
    const old = await db.getAllAsync<{ id: number; image_uri: string }>(
      'SELECT id, image_uri FROM complaint_photos WHERE complaint_id = ?',
      [complaintId]
    );
    for (const photo of old.filter((p) => !input.photos.includes(p.image_uri))) {
      await db.runAsync('DELETE FROM complaint_photos WHERE id = ?', [photo.id]);
    }
    for (const uri of input.photos.filter((u) => !old.some((p) => p.image_uri === u))) {
      await db.runAsync('INSERT INTO complaint_photos (complaint_id, image_uri) VALUES (?, ?)', [complaintId, uri]);
    }
  });
  return complaintId;
}

export async function updateComplaint(
  db: SQLiteDatabase,
  id: number,
  changes: Partial<Pick<ComplaintRow, 'problem_key' | 'status' | 'recheck_date'>>
): Promise<void> {
  const entries = Object.entries(changes);
  if (entries.length === 0) return;
  await db.runAsync(`UPDATE complaints SET ${entries.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`, [
    ...entries.map(([, v]) => v),
    id,
  ]);
}

export async function deleteComplaint(db: SQLiteDatabase, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM complaint_photos WHERE complaint_id = ?', [id]);
    await db.runAsync('DELETE FROM complaints WHERE id = ?', [id]);
  });
}

/**
 * Penanaman yang berlaku untuk petak pada tanggal keluhan: petak itu sendiri, lalu jadwal
 * "semua lahan". Tanpa petak, satu-satunya jadwal di musim ini juga dipakai.
 */
export function plantingFor(
  plantings: Planting[],
  plotId: number | null,
  date: string
): Planting | undefined {
  const planted = plantings
    .filter((p) => p.planting_date <= date)
    .sort((a, b) => b.planting_date.localeCompare(a.planting_date));
  return (
    planted.find((p) => p.plot_id === plotId) ??
    planted.find((p) => p.plot_id === null) ??
    (plotId === null && planted.length === 1 ? planted[0] : undefined)
  );
}
