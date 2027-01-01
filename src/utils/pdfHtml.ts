/**
 * Pure PDF report HTML builder (no expo/react-native imports — testable)
 * Tier: Laporan PDF/Cetak ringkasan musim.
 */

import type { OpeningGrainProfit, PlotProfit } from './plotProfit';
import type { SeasonCarry } from './seasonStock';

export interface PdfBudgetRow {
  category: string;
  budgetAmount: number;
  actualAmount: number;
  percentUsed: number;
}

export interface PdfDebtRow {
  type: string;
  counterparty: string;
  amount: number;
  paidAmount: number;
  remaining?: number;
  /** Asal/tujuan bila dibawa antar musim */
  carryNote?: string;
  dueDate: string | null;
}

export interface PdfHarvestRow {
  date: string;
  harvestMethod: string;
  grainUnit: string;
  grossWeight: number;
  gacongWeight: number;
  sharePercent: number;
  ownerShareWeight: number;
  netGkp: number;
  gkgWeight: number;
}

export interface PdfReportData {
  seasonCode: string;
  landSizeM2: number;
  refPricePerKg: number;
  exportedAt: string;
  totals: {
    totalExpenses: number;
    totalGKP: number;
    totalGKG: number;
    totalRevenue: number;
    totalRevenueEstimate: number;
    totalGacongWeight: number;
    zakatKg: number;
    zakatRp: number;
    hppPerKg: number;
    netProfit: number;
    roiPercent: number;
  };
  budgets: PdfBudgetRow[];
  debts: PdfDebtRow[];
  plots: Array<{ name: string; landSizeM2: number; note: string | null }>;
  plotProfits?: PlotProfit[];
  openingGrain?: OpeningGrainProfit | null;
  carry?: SeasonCarry;
  activities: Array<{
    activityType: string;
    title: string;
    date: string;
    note: string | null;
  }>;
  expenses: Array<{ title: string; category: string; amount: number; date: string }>;
  harvests?: PdfHarvestRow[];
  sales: Array<{
    gkgSold: number;
    pricePerKg: number;
    totalRevenue: number;
    buyerName: string | null;
    date: string;
  }>;
}

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rupiah(n: number): string {
  if (!isFinite(n)) return 'Rp 0';
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

function kg(n: number): string {
  if (!isFinite(n)) return '0';
  return `${(Math.round(n * 10) / 10).toLocaleString('id-ID')} kg`;
}

function table(headers: string[], rows: string[][]): string {
  const thead = headers.map((h) => `<th>${esc(h)}</th>`).join('');
  const body = rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('');
  return `<table><thead><tr>${thead}</tr></thead><tbody>${body}</tbody></table>`;
}

export function buildReportHtml(data: PdfReportData): string {
  const { totals: t } = data;
  const ha = data.landSizeM2 > 0 ? data.landSizeM2 / 10000 : 0;

  const summaryRows: string[][] = [
    ['Total Pengeluaran (Modal)', rupiah(t.totalExpenses)],
    ['Total Panen (GKP)', kg(t.totalGKP)],
    ['Hasil Bersih GKG', kg(t.totalGKG)],
    ['Biaya Gacong', kg(t.totalGacongWeight)],
    ['Pendapatan Terjual', rupiah(t.totalRevenue)],
    ...(data.carry && data.carry.openingGkg > 0
      ? [[`Gabah Bawaan dari ${esc(data.carry.openingFrom)}`, `${kg(data.carry.openingGkg)} (nilai awal ${rupiah(data.carry.openingGkg * data.carry.openingPrice)}, dikurangkan)`]]
      : []),
    ...(data.carry && data.carry.carriedOutGkg > 0
      ? [[`Gabah Dibawa ke ${esc(data.carry.carriedTo)}`, `${kg(data.carry.carriedOutGkg)} (${rupiah(data.carry.carriedOutValue)})`]]
      : []),
    ['Estimasi Pendapatan Total', rupiah(t.totalRevenueEstimate)],
    ['HPP per kg', rupiah(t.hppPerKg)],
    ['Zakat (kg)', kg(t.zakatKg)],
    ['Zakat (Rp)', rupiah(t.zakatRp)],
    ['Laba Bersih (setelah zakat)', rupiah(t.netProfit)],
    ['ROI / Margin', `${t.roiPercent.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`],
  ];

  const budgetRows = data.budgets.map((b) => [
    esc(b.category),
    rupiah(b.budgetAmount),
    rupiah(b.actualAmount),
    `${b.percentUsed.toFixed(0)}%`,
  ]);

  const debtRows = data.debts.map((d) => [
    d.type === 'loan_in' ? 'Hutang' : 'Piutang',
    esc(d.counterparty) + (d.carryNote ? ` (${esc(d.carryNote)})` : ''),
    rupiah(d.amount),
    rupiah(d.paidAmount),
    d.remaining === undefined ? '—' : rupiah(d.remaining),
    d.dueDate ? esc(d.dueDate) : '—',
  ]);

  const plotRows = data.plots.map((p) => [
    esc(p.name),
    `${Math.round(p.landSizeM2).toLocaleString('id-ID')} m²`,
    esc(p.note ?? ''),
  ]);

  const plotProfitRows = (data.plotProfits ?? []).map((p) => [
    esc(p.name),
    kg(p.gkg),
    rupiah(p.revenue),
    rupiah(p.totalCost),
    rupiah(p.zakatRp),
    rupiah(p.profit),
  ]);

  if (data.openingGrain) {
    const g = data.openingGrain;
    plotProfitRows.push(['Gabah bawaan', kg(g.gkg), rupiah(g.soldRevenue + g.unsoldValue), rupiah(g.cost), '—', rupiah(g.profit)]);
  }

  const activityRows = data.activities.map((a) => [
    esc(a.date),
    esc(a.activityType),
    esc(a.title),
    esc(a.note ?? ''),
  ]);

  const expenseRows = data.expenses.map((e) => [
    esc(e.date),
    esc(e.title),
    esc(e.category),
    rupiah(e.amount),
  ]);

  const saleRows = data.sales.map((s) => [
    esc(s.date),
    `${Math.round(s.gkgSold).toLocaleString('id-ID')} kg`,
    rupiah(s.pricePerKg),
    esc(s.buyerName ?? ''),
    rupiah(s.totalRevenue),
  ]);

  const harvestRows = (data.harvests ?? []).map((h) => {
    const isMaro = h.harvestMethod === 'maro';
    const unit = (h.grainUnit || 'gkp').toUpperCase();
    const methodLabel = isMaro
      ? `Maro ${(Math.round(h.sharePercent * 10) / 10).toLocaleString('id-ID')}% (${unit})`
      : 'Panen Sendiri';
    return [
      esc(h.date),
      esc(methodLabel),
      `${kg(h.grossWeight)} ${esc(unit)}`,
      h.gacongWeight > 0 ? `${kg(h.gacongWeight)} ${esc(unit)}` : '—',
      isMaro ? `${kg(h.ownerShareWeight)} ${esc(unit)}` : '—',
      kg(h.gkgWeight),
    ];
  });

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  @page { margin: 16mm; }
  body { font-family: Helvetica, Arial, sans-serif; font-size: 11px; color: #1f2937; margin: 0; }
  h1 { font-size: 20px; color: #047857; margin: 0 0 2px; }
  h2 { font-size: 13px; color: #047857; border-bottom: 1px solid #d1d5db; padding-bottom: 3px; margin: 18px 0 8px; }
  .sub { color: #6b7280; font-size: 11px; margin-bottom: 14px; }
  .meta { color: #374151; font-size: 11px; margin-bottom: 2px; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  th { background: #ecfdf5; color: #065f46; text-align: left; padding: 5px 6px; border: 1px solid #d1d5db; font-size: 10px; }
  td { padding: 4px 6px; border: 1px solid #e5e7eb; font-size: 10px; }
  tr:nth-child(even) td { background: #f9fafb; }
  .total-line { font-weight: bold; }
  .empty { color: #9ca3af; font-style: italic; }
</style>
</head>
<body>
  <h1>SawahArtha — Laporan Musim ${esc(data.seasonCode)}</h1>
  <div class="sub">Dibuat ${esc(data.exportedAt)} · Laporan ringkasan untuk koperasi/bank</div>
  <div class="meta">Luas lahan: ${Math.round(data.landSizeM2).toLocaleString('id-ID')} m² (${ha.toFixed(2)} ha)</div>
  <div class="meta">Harga referensi: ${rupiah(data.refPricePerKg)}/kg</div>

  <h2>Ringkasan Keuangan</h2>
  ${table(['Metrik', 'Nilai'], summaryRows)}

  <h2>Anggaran per Kategori</h2>
  ${data.budgets.length ? table(['Kategori', 'Anggaran', 'Realisasi', 'Terpakai'], budgetRows) : '<div class="empty">Tidak ada data anggaran.</div>'}

  <h2>Hutang & Piutang</h2>
  ${data.debts.length ? table(['Jenis', 'Lawan Transaksi', 'Pokok', 'Terbayar', 'Sisa', 'Jatuh Tempo'], debtRows) : '<div class="empty">Tidak ada data hutang/piutang.</div>'}

  <h2>Petak Lahan</h2>
  ${data.plots.length ? table(['Nama', 'Luas', 'Catatan'], plotRows) : '<div class="empty">Belum ada petak lahan.</div>'}

  ${plotProfitRows.length ? `<h2>Laba per Petak</h2>
  ${table(['Petak', 'Hasil GKG', 'Pendapatan*', 'Biaya*', 'Zakat', 'Laba'], plotProfitRows)}
  <div class="sub">* Termasuk taksiran gabah yang belum terjual dan bagian dari catatan tanpa petak (biaya dan panen dibagi menurut luas, penjualan menurut sisa gabah).</div>` : ''}

  <h2>Jurnal Kegiatan Tani</h2>
  ${data.activities.length ? table(['Tanggal', 'Jenis', 'Kegiatan', 'Catatan'], activityRows) : '<div class="empty">Belum ada kegiatan tercatat.</div>'}

  <h2>Pengeluaran</h2>
  ${data.expenses.length ? table(['Tanggal', 'Judul', 'Kategori', 'Jumlah'], expenseRows) : '<div class="empty">Tidak ada pengeluaran.</div>'}

  ${data.harvests !== undefined ? `<h2>Riwayat Panen</h2>\n  ${data.harvests.length ? table(['Tanggal', 'Metode', 'Total Panen', 'Gacong', 'Porsi Pemilik', 'Porsi Anda (GKG)'], harvestRows) : '<div class="empty">Tidak ada data panen.</div>'}` : ''}

  <h2>Penjualan Gabah</h2>
  ${data.sales.length ? table(['Tanggal', 'Berat', 'Harga/kg', 'Pembeli', 'Total'], saleRows) : '<div class="empty">Tidak ada penjualan.</div>'}
</body>
</html>`;
}
