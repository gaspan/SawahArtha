import { type SQLiteDatabase } from 'expo-sqlite';
import {
  HARVEST_MANDIRI,
  GRAIN_GKP,
  type HarvestMethod,
  type GrainUnit,
} from '../utils/zakat';
import { toLocalDateString } from '../utils/dateUtil';

export interface Income {
  id: number;
  gkp_weight: number;
  gkg_weight: number;
  gacong_type: string;
  gacong_input: number;
  gacong_weight: number;
  net_gkp: number;
  harvest_method: HarvestMethod;
  grain_unit: GrainUnit;
  gross_weight: number;
  share_percent: number;
  owner_share_weight: number;
  season_code: string;
  date: string;
  plot_id: number | null;
}

export interface IncomeInput {
  gkp_weight: number;
  gkg_weight: number;
  gacong_type: string;
  gacong_input: number;
  gacong_weight: number;
  net_gkp: number;
  harvest_method?: HarvestMethod;
  grain_unit?: GrainUnit;
  gross_weight?: number;
  share_percent?: number;
  owner_share_weight?: number;
  season_code: string;
  plot_id?: number | null;
  /** YYYY-MM-DD; default hari ini */
  date?: string;
}

export type IncomeUpdate = Required<Omit<IncomeInput, 'season_code'>>;

export async function getAllIncome(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<Income[]> {
  return db.getAllAsync<Income>(
    `SELECT
      id,
      gkp_weight,
      gkg_weight,
      gacong_type,
      gacong_input,
      gacong_weight,
      net_gkp,
      COALESCE(harvest_method, 'mandiri') AS harvest_method,
      COALESCE(grain_unit, 'gkp') AS grain_unit,
      COALESCE(gross_weight, gkp_weight) AS gross_weight,
      COALESCE(share_percent, 100) AS share_percent,
      COALESCE(owner_share_weight, 0) AS owner_share_weight,
      season_code,
      date,
      plot_id
    FROM income
    WHERE season_code = ?
    ORDER BY date DESC, id DESC`,
    [seasonCode]
  );
}

export async function addIncome(
  db: SQLiteDatabase,
  income: IncomeInput
): Promise<number> {
  const harvestMethod = income.harvest_method ?? HARVEST_MANDIRI;
  const grainUnit = income.grain_unit ?? GRAIN_GKP;
  const grossWeight = income.gross_weight ?? income.gkp_weight;
  const sharePercent = income.share_percent ?? 100;
  const ownerShareWeight = income.owner_share_weight ?? 0;

  const result = await db.runAsync(
    `INSERT INTO income (
      gkp_weight,
      gkg_weight,
      gacong_type,
      gacong_input,
      gacong_weight,
      net_gkp,
      harvest_method,
      grain_unit,
      gross_weight,
      share_percent,
      owner_share_weight,
      season_code,
      date,
      plot_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      income.gkp_weight,
      income.gkg_weight,
      income.gacong_type,
      income.gacong_input,
      income.gacong_weight,
      income.net_gkp,
      harvestMethod,
      grainUnit,
      grossWeight,
      sharePercent,
      ownerShareWeight,
      income.season_code,
      income.date ?? toLocalDateString(),
      income.plot_id ?? null,
    ]
  );
  return result.lastInsertRowId;
}

export async function updateIncome(
  db: SQLiteDatabase,
  id: number,
  income: IncomeUpdate
): Promise<void> {
  await db.runAsync(
    `UPDATE income SET
      gkp_weight = ?, gkg_weight = ?, gacong_type = ?, gacong_input = ?, gacong_weight = ?, net_gkp = ?,
      harvest_method = ?, grain_unit = ?, gross_weight = ?, share_percent = ?, owner_share_weight = ?,
      plot_id = ?, date = ?
    WHERE id = ?`,
    [
      income.gkp_weight,
      income.gkg_weight,
      income.gacong_type,
      income.gacong_input,
      income.gacong_weight,
      income.net_gkp,
      income.harvest_method,
      income.grain_unit,
      income.gross_weight,
      income.share_percent,
      income.owner_share_weight,
      income.plot_id,
      income.date,
      id,
    ]
  );
}

export async function deleteIncome(
  db: SQLiteDatabase,
  id: number
): Promise<void> {
  await db.runAsync('DELETE FROM income WHERE id = ?', [id]);
}

export function isValidGKG(value: number): boolean {
  return value > 0 && isFinite(value) && !isNaN(value);
}

export async function updateIncomeGKG(
  db: SQLiteDatabase,
  id: number,
  gkgWeight: number,
): Promise<void> {
  await db.runAsync('UPDATE income SET gkg_weight = ? WHERE id = ?', [gkgWeight, id]);
}

export async function getTotalGKG(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<number> {
  const result = await db.getFirstAsync<{ total: number | null }>(
    'SELECT SUM(gkg_weight) as total FROM income WHERE season_code = ?',
    [seasonCode]
  );
  return result?.total ?? 0;
}

export async function getTotalGKP(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<number> {
  const result = await db.getFirstAsync<{ total: number | null }>(
    'SELECT SUM(gkp_weight) as total FROM income WHERE season_code = ?',
    [seasonCode]
  );
  return result?.total ?? 0;
}

export async function getTotalGacongWeight(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<number> {
  const result = await db.getFirstAsync<{ total: number | null }>(
    'SELECT SUM(gacong_weight) as total FROM income WHERE season_code = ?',
    [seasonCode]
  );
  return result?.total ?? 0;
}
