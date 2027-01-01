/**
 * Zakat Pertanian Calculator
 *
 * Based on Indonesian rice farming standards:
 * - Net GKP to GKG conversion: 80% (standard moisture reduction)
 * - Nisab: 520 kg beras (BAZNAS, PMA No. 52/2014), converted to GKG using
 *   rendemen (GKG → beras milling yield). Default rendemen: 60%.
 *   Nisab GKG = 520 / rendemen ≈ 866.67 kg at 60%.
 * - Rate: 5% (for irrigated/artificial irrigation farming with high operational costs)
 * - Gacong (harvest fee) is deducted from gross GKP before GKG conversion
 */

export const NISAB_BERAS_KG = 520;
export const DEFAULT_RENDEMEN_RATIO = 0.6;
export const ZAKAT_RATE = 0.05;
export const GKP_TO_GKG_RATIO = 0.8;

export const GACONG_BERAT = 'berat';
export const GACONG_PEMBAGIAN = 'pembagian';
export type GacongType = typeof GACONG_BERAT | typeof GACONG_PEMBAGIAN;

export const HARVEST_MANDIRI = 'mandiri';
export const HARVEST_MARO = 'maro';
export type HarvestMethod = typeof HARVEST_MANDIRI | typeof HARVEST_MARO;

export const GRAIN_GKP = 'gkp';
export const GRAIN_GKG = 'gkg';
export type GrainUnit = typeof GRAIN_GKP | typeof GRAIN_GKG;

export interface MaroCalculationInput {
  grossWeight: number;
  grainUnit: GrainUnit;
  gacongType: GacongType;
  gacongInput: number;
  sharePercent: number;
  manualGkgInput?: string | number;
}

export interface MaroCalculationResult {
  grossWeight: number;
  gacongWeight: number;
  afterGacongWeight: number;
  sharePercent: number;
  ownerPercent: number;
  penggarapShareWeight: number;
  ownerShareWeight: number;
  gkpWeight: number;
  netGkp: number;
  estimatedGKG: number;
  effectiveGKG: number;
  gkgIsEstimated: boolean;
}

let currentRendemen = DEFAULT_RENDEMEN_RATIO;

export function setRendemenRatio(ratio: number): void {
  if (isNaN(ratio) || ratio <= 0) return;
  currentRendemen = ratio;
}

export function getRendemenRatio(): number {
  return currentRendemen;
}

export function getNisabGKG(rendemen = currentRendemen): number {
  return NISAB_BERAS_KG / rendemen;
}

/**
 * Calculate gacong (harvest fee) deduction weight in kg.
 * - 'berat': direct kg deduction (gacongInput = kg)
 * - 'pembagian': fraction deduction (gacongInput = denominator n, e.g. 6 for 1/6)
 */
export function calculateGacongWeight(
  gkpWeight: number,
  gacongType: GacongType,
  gacongInput: number,
): number {
  if (gacongInput <= 0 || gkpWeight <= 0) return 0;
  if (gacongType === GACONG_BERAT) return Math.min(gacongInput, gkpWeight);
  return gkpWeight / gacongInput;
}

/**
 * Net GKP after gacong deduction (what the farmer actually keeps)
 */
export function calculateNetGKP(gkpWeight: number, gacongWeight: number): number {
  return Math.max(gkpWeight - gacongWeight, 0);
}

/**
 * Convert net GKP (Gabah Kering Panen after gacong) to GKG (Gabah Kering Giling)
 */
export function calculateGKG(netGkp: number): number {
  return netGkp * GKP_TO_GKG_RATIO;
}

/**
 * Resolve effective GKG weight between user-entered actual weight
 * and the automatic estimate (netGKP x 0.8).
 * Returns isEstimated=true when falling back to the estimate.
 */
export function resolveGKG(
  estimatedGKG: number,
  userInput: string | number,
): { value: number; isEstimated: boolean } {
  const parsed = typeof userInput === 'string' ? parseFloat(userInput) : userInput;
  const valid = !isNaN(parsed) && parsed > 0;
  return valid
    ? { value: parsed, isEstimated: false }
    : { value: estimatedGKG, isEstimated: true };
}

/**
 * Check if a stored gkg_weight is still the automatic estimate
 * (netGKP × GKP_TO_GKG_RATIO) or was manually overwritten.
 * Within tolerance=0.5kg for floating-point rounding.
 */
export function isEstimatedGKG(gkgWeight: number, netGkp: number, tolerance = 0.5): boolean {
  const estimated = calculateGKG(netGkp);
  return Math.abs(gkgWeight - estimated) <= tolerance;
}

/**
 * Validate sharecropping percentage (penggarap share: > 0 and <= 100).
 */
export function isValidSharePercent(value: number): boolean {
  return isFinite(value) && !isNaN(value) && value > 0 && value <= 100;
}

/**
 * Calculate harvest split for Maro / Bagi Hasil (sharecropper) mode.
 * Optional gacong is deducted from gross weight before applying share percentage.
 */
export function calculateMaroHarvest(input: MaroCalculationInput): MaroCalculationResult {
  const safeGross = isFinite(input.grossWeight) && input.grossWeight > 0 ? input.grossWeight : 0;
  const gacongWeight = calculateGacongWeight(safeGross, input.gacongType, input.gacongInput);
  const afterGacongWeight = calculateNetGKP(safeGross, gacongWeight);

  const validPct = isValidSharePercent(input.sharePercent);
  const sharePercent = validPct ? input.sharePercent : 0;
  const ownerPercent = validPct ? Math.max(100 - sharePercent, 0) : 0;

  const penggarapShareWeight = validPct ? afterGacongWeight * (sharePercent / 100) : 0;
  const ownerShareWeight = validPct ? Math.max(afterGacongWeight - penggarapShareWeight, 0) : 0;

  if (input.grainUnit === GRAIN_GKG) {
    return {
      grossWeight: safeGross,
      gacongWeight,
      afterGacongWeight,
      sharePercent,
      ownerPercent,
      penggarapShareWeight,
      ownerShareWeight,
      gkpWeight: 0,
      netGkp: 0,
      estimatedGKG: penggarapShareWeight,
      effectiveGKG: penggarapShareWeight,
      gkgIsEstimated: false,
    };
  }

  const estimatedGKG = calculateGKG(penggarapShareWeight);
  const resolved = resolveGKG(estimatedGKG, input.manualGkgInput ?? '');

  return {
    grossWeight: safeGross,
    gacongWeight,
    afterGacongWeight,
    sharePercent,
    ownerPercent,
    penggarapShareWeight,
    ownerShareWeight,
    gkpWeight: safeGross,
    netGkp: penggarapShareWeight,
    estimatedGKG,
    effectiveGKG: resolved.value,
    gkgIsEstimated: resolved.isEstimated,
  };
}

/**
 * Check whether a stored income record's gkg_weight is still an automatic GKP→GKG estimate.
 * Records entered directly in GKG are always actual ('riil').
 */
export function isRecordEstimatedGKG(record: {
  gkg_weight: number;
  net_gkp: number;
  grain_unit?: string | null;
}): boolean {
  if (record.grain_unit === GRAIN_GKG) return false;
  return isEstimatedGKG(record.gkg_weight, record.net_gkp);
}

/**
 * Check if zakat is obligatory based on total GKG
 */
export function isZakatWajib(totalGKG: number): boolean {
  return totalGKG >= getNisabGKG();
}

/**
 * Calculate zakat amount in kilograms
 */
export function calculateZakatKg(totalGKG: number): number {
  if (!isZakatWajib(totalGKG)) return 0;
  return totalGKG * ZAKAT_RATE;
}

/**
 * Calculate zakat amount in Rupiah
 * Uses the provided price per kg (selling price of grain)
 */
export function calculateZakatRupiah(zakatKg: number, pricePerKg: number): number {
  if (!pricePerKg || pricePerKg <= 0) return 0;
  return zakatKg * pricePerKg;
}

/**
 * Harga untuk menaksir gabah yang belum terjual: harga referensi musim, atau
 * rata-rata harga jual bila referensi belum diisi (0). Dibulatkan ke rupiah.
 */
export function resolveRefPrice(refPrice: number | null | undefined, avgPrice: number): number {
  if (refPrice && refPrice > 0) return refPrice;
  return avgPrice > 0 ? Math.round(avgPrice) : 0;
}

/** Harga untuk menilai zakat & gacong: harga jual nyata, atau harga referensi bila belum ada penjualan. */
export function resolveValuationPrice(avgPrice: number, refPrice: number | null | undefined): number {
  return avgPrice > 0 ? avgPrice : resolveRefPrice(refPrice, avgPrice);
}

/**
 * Get comprehensive zakat calculation result
 */
export function getZakatSummary(totalGKG: number, avgPricePerKg: number) {
  const rendemen = getRendemenRatio();
  const nisab = getNisabGKG(rendemen);
  const wajib = isZakatWajib(totalGKG);
  const zakatKg = calculateZakatKg(totalGKG);
  const zakatRp = calculateZakatRupiah(zakatKg, avgPricePerKg);
  const progressToNisab = Math.min((totalGKG / nisab) * 100, 100);

  return {
    wajib,
    totalGKG,
    nisab,
    nisabBerasKg: NISAB_BERAS_KG,
    rendemen,
    rate: ZAKAT_RATE,
    zakatKg,
    zakatRp,
    progressToNisab,
    remainingToNisab: Math.max(nisab - totalGKG, 0),
  };
}
