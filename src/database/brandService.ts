/**
 * BrandService - daftar merek obat milik pengguna, diisi sendiri dari label kemasan.
 * Hanya tersimpan di database HP; jangan menaruh data merek di kode sumber.
 */
import { type SQLiteDatabase } from 'expo-sqlite';

interface BrandRow {
  id: number;
  name: string;
  active_ingredient: string;
  /** Kunci PADDY_PROBLEMS dipisah koma */
  targets: string;
  registration_no: string | null;
  note: string | null;
}

export interface Brand extends Omit<BrandRow, 'targets'> {
  targets: string[];
}

export interface BrandInput {
  name: string;
  activeIngredient: string;
  targets: string[];
  registrationNo: string | null;
  note: string | null;
}

export async function getBrands(db: SQLiteDatabase): Promise<Brand[]> {
  const rows = await db.getAllAsync<BrandRow>('SELECT * FROM pesticide_brands ORDER BY name COLLATE NOCASE, id');
  return rows.map((row) => ({ ...row, targets: row.targets.split(',').filter(Boolean) }));
}

/** Tambah merek, atau ubah isinya bila `id` diberikan. */
export async function saveBrand(db: SQLiteDatabase, input: BrandInput, id?: number): Promise<void> {
  const values = [input.name, input.activeIngredient, input.targets.join(','), input.registrationNo, input.note];
  if (id === undefined) {
    await db.runAsync(
      'INSERT INTO pesticide_brands (name, active_ingredient, targets, registration_no, note) VALUES (?, ?, ?, ?, ?)',
      values
    );
  } else {
    await db.runAsync(
      'UPDATE pesticide_brands SET name = ?, active_ingredient = ?, targets = ?, registration_no = ?, note = ? WHERE id = ?',
      [...values, id]
    );
  }
}

export async function deleteBrand(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM pesticide_brands WHERE id = ?', [id]);
}
