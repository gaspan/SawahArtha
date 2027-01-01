/**
 * Stok & nilai gabah satu musim, termasuk gabah bawaan (murni — unit-testable).
 *
 * Gabah yang dibawa dinilai dengan harga acuan musim asal saat dipindahkan:
 * - musim asal tetap mendapat nilainya, jadi labanya tidak berubah;
 * - musim tujuan memperlakukannya sebagai modal stok, jadi labanya hanya selisih harga.
 * Zakat tidak dihitung lagi karena gabah bawaan bukan hasil panen musim tujuan.
 */
export interface SeasonCarry {
  openingGkg: number;
  openingPrice: number;
  openingFrom: string | null;
  carriedOutGkg: number;
  carriedOutValue: number;
  carriedTo: string | null;
}

export interface SeasonCarrySource {
  season_code: string;
  opening_gkg?: number | null;
  opening_price?: number | null;
  opening_from?: string | null;
}

export function getSeasonCarry(seasons: SeasonCarrySource[], seasonCode: string): SeasonCarry {
  const own = seasons.find((s) => s.season_code === seasonCode);
  const next = seasons.filter((s) => s.opening_from === seasonCode && (s.opening_gkg ?? 0) > 0);
  return {
    openingGkg: own?.opening_gkg ?? 0,
    openingPrice: own?.opening_price ?? 0,
    openingFrom: own?.opening_from ?? null,
    carriedOutGkg: next.reduce((t, s) => t + (s.opening_gkg ?? 0), 0),
    carriedOutValue: next.reduce((t, s) => t + (s.opening_gkg ?? 0) * (s.opening_price ?? 0), 0),
    carriedTo: next.length > 0 ? next.map((s) => s.season_code).join(', ') : null,
  };
}

export interface SeasonStockInput {
  harvestedGkg: number;
  soldGkg: number;
  salesRevenue: number;
  refPrice: number;
  carry: SeasonCarry;
}

export interface SeasonStock {
  /** Sisa gabah yang masih bisa dijual di musim ini */
  unsoldGkg: number;
  /** Penjualan + gabah yang dibawa keluar − modal gabah bawaan */
  realizedRevenue: number;
  /** realizedRevenue + taksiran gabah yang belum terjual */
  revenueEstimate: number;
}

export function computeSeasonStock(input: SeasonStockInput): SeasonStock {
  const { carry } = input;
  const unsoldGkg = Math.max(
    0,
    carry.openingGkg + input.harvestedGkg - input.soldGkg - carry.carriedOutGkg
  );
  const realizedRevenue =
    input.salesRevenue + carry.carriedOutValue - carry.openingGkg * carry.openingPrice;
  return { unsoldGkg, realizedRevenue, revenueEstimate: realizedRevenue + unsoldGkg * input.refPrice };
}
