/**
 * Pure CSV formatting & parsing helpers for harvest (Panen) rows.
 */
import {
  HARVEST_MANDIRI,
  HARVEST_MARO,
  GRAIN_GKP,
  GRAIN_GKG,
  type HarvestMethod,
  type GrainUnit,
} from './zakat';

export interface PanenCsvFields {
  gkp_weight?: number;
  gkg_weight?: number;
  gacong_weight?: number;
  harvest_method?: string;
  grain_unit?: string;
  gross_weight?: number;
  share_percent?: number;
  owner_share_weight?: number;
}

export interface ParsedPanenCsvDetail {
  gkpWeight: number;
  gkgWeight: number;
  gacongWeight: number;
  netGkp: number;
  harvestMethod: HarvestMethod;
  grainUnit: GrainUnit;
  grossWeight: number;
  sharePercent: number;
  ownerShareWeight: number;
}

export function parseLocaleNumber(str: string): number {
  if (!str) return 0;
  const clean = str.replace(/[^\d.,]/g, '');
  if (clean.includes('.') && clean.includes(',')) {
    return parseFloat(clean.replace(/\./g, '').replace(/,/g, '.'));
  }
  if (clean.includes(',')) {
    return parseFloat(clean.replace(/,/g, '.'));
  }
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts[parts.length - 1].length === 3) {
      return parseFloat(clean.replace(/\./g, ''));
    }
    return parseFloat(clean);
  }
  return parseFloat(clean) || 0;
}

export function formatPanenCsvDetail(record: PanenCsvFields): string {
  const isMaro = record.harvest_method === HARVEST_MARO;
  const unit = (record.grain_unit || GRAIN_GKP).toUpperCase();
  const parts: string[] = [];

  if (isMaro) {
    parts.push(`Maro ${record.share_percent ?? 50}% (${unit})`);
    parts.push(`Total ${unit}: ${record.gross_weight ?? record.gkp_weight ?? 0} kg`);
    parts.push(`Pemilik: ${record.owner_share_weight ?? 0} kg`);
    if ((record.gacong_weight || 0) > 0) {
      parts.push(`Gacong: ${record.gacong_weight} kg`);
    }
  }

  parts.push(`GKP: ${record.gkp_weight || 0} kg`);
  parts.push(`GKG: ${record.gkg_weight || 0} kg`);
  return parts.join(' | ');
}

export function parsePanenCsvDetail(detailText: string): ParsedPanenCsvDetail {
  const gkpMatch = detailText.match(/(?:^|\|\s*)GKP:\s*([0-9.,]+)/i);
  const gkgMatch = detailText.match(/(?:^|\|\s*)GKG:\s*([0-9.,]+)/i);
  const maroMatch = detailText.match(/Maro\s+([0-9.,]+)%\s*\((GKP|GKG)\)/i);
  const totalMatch = detailText.match(/Total\s+(?:GKP|GKG):\s*([0-9.,]+)/i);
  const pemilikMatch = detailText.match(/Pemilik:\s*([0-9.,]+)/i);
  const gacongMatch = detailText.match(/Gacong:\s*([0-9.,]+)/i);

  const gkpWeight = gkpMatch ? parseLocaleNumber(gkpMatch[1]) : 0;
  const gkgWeight = gkgMatch ? parseLocaleNumber(gkgMatch[1]) : gkpWeight * 0.85;
  const isMaro = Boolean(maroMatch);
  const harvestMethod: HarvestMethod = isMaro ? HARVEST_MARO : HARVEST_MANDIRI;
  const grainUnit: GrainUnit =
    maroMatch && maroMatch[2].toLowerCase() === GRAIN_GKG ? GRAIN_GKG : GRAIN_GKP;
  const sharePercent = maroMatch ? parseLocaleNumber(maroMatch[1]) || 50 : 100;
  const grossWeight = isMaro && totalMatch ? parseLocaleNumber(totalMatch[1]) : gkpWeight;
  const ownerShareWeight = isMaro && pemilikMatch ? parseLocaleNumber(pemilikMatch[1]) : 0;
  const gacongWeight = isMaro && gacongMatch ? parseLocaleNumber(gacongMatch[1]) : 0;
  const netGkp = isMaro
    ? grainUnit === GRAIN_GKP
      ? Math.max(grossWeight - gacongWeight - ownerShareWeight, 0)
      : 0
    : gkpWeight;

  return {
    gkpWeight,
    gkgWeight,
    gacongWeight,
    netGkp,
    harvestMethod,
    grainUnit,
    grossWeight,
    sharePercent,
    ownerShareWeight,
  };
}
