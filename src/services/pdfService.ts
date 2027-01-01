/**
 * PDFService - Laporan PDF ringkasan musim (untuk koperasi/bank)
 * Query DB → build HTML → printToFileAsync → share.
 */
import * as Print from 'expo-print';
import { shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';
import { type SQLiteDatabase } from 'expo-sqlite';
import { buildReportHtml, type PdfReportData } from '../utils/pdfHtml';
import { getZakatSummary, resolveRefPrice, resolveValuationPrice } from '../utils/zakat';
import { computePlotProfits } from '../utils/plotProfit';
import { computeSeasonStock, getSeasonCarry } from '../utils/seasonStock';
import { getAllSeasons } from '../database/seasonService';
import { getDebtBalance, getDebts } from '../database/debtService';
import { toLocalDateString } from '../utils/dateUtil';

export async function buildPdfReport(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<{ uri: string; fileName: string }> {
  const seasons = await getAllSeasons(db);
  const season = seasons.find((s) => s.season_code === seasonCode);
  const carry = getSeasonCarry(seasons, seasonCode);

  const expenses = await db.getAllAsync<{
    title: string;
    category: string;
    amount: number;
    date: string;
    plot_id: number | null;
  }>('SELECT title, category, amount, date, plot_id FROM expenses WHERE season_code = ? ORDER BY date ASC', [seasonCode]);

  const income = await db.getAllAsync<{
    date: string;
    gkp_weight: number;
    gkg_weight: number;
    gacong_weight: number;
    net_gkp: number;
    harvest_method: string | null;
    grain_unit: string | null;
    gross_weight: number | null;
    share_percent: number | null;
    owner_share_weight: number | null;
    plot_id: number | null;
  }>(
    `SELECT
      date,
      gkp_weight,
      gkg_weight,
      gacong_weight,
      net_gkp,
      COALESCE(harvest_method, 'mandiri') AS harvest_method,
      COALESCE(grain_unit, 'gkp') AS grain_unit,
      COALESCE(gross_weight, gkp_weight) AS gross_weight,
      COALESCE(share_percent, 100) AS share_percent,
      COALESCE(owner_share_weight, 0) AS owner_share_weight,
      plot_id
    FROM income WHERE season_code = ? ORDER BY date ASC`,
    [seasonCode]
  );

  const sales = await db.getAllAsync<{
    gkg_sold: number;
    price_per_kg: number;
    total_revenue: number;
    buyer_name: string | null;
    date: string;
    plot_id: number | null;
  }>('SELECT gkg_sold, price_per_kg, total_revenue, buyer_name, date, plot_id FROM sales WHERE season_code = ? ORDER BY date ASC', [seasonCode]);

  const budgets = await db.getAllAsync<{
    category: string;
    amount: number;
  }>('SELECT category, amount FROM budgets WHERE season_code = ?', [seasonCode]);

  const debts = await getDebts(db, seasonCode);

  const plots = await db.getAllAsync<{
    id: number;
    name: string;
    land_size_m2: number;
    note: string | null;
  }>('SELECT id, name, land_size_m2, note FROM plots WHERE season_code = ?', [seasonCode]);

  const activities = await db.getAllAsync<{
    activity_type: string;
    title: string;
    date: string;
    note: string | null;
  }>('SELECT activity_type, title, date, note FROM farming_activities WHERE season_code = ? ORDER BY date ASC', [seasonCode]);

  // ── Compute totals ──
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const totalGKP = income.reduce((s, i) => s + i.gkp_weight, 0);
  const totalGKG = income.reduce((s, i) => s + i.gkg_weight, 0);
  const totalGacongWeight = income.reduce((s, i) => s + (i.gacong_weight || 0), 0);
  const totalRevenue = sales.reduce((s, x) => s + x.total_revenue, 0);
  const totalGKGSold = sales.reduce((s, x) => s + x.gkg_sold, 0);
  const avgPricePerKg = totalGKGSold > 0 ? totalRevenue / totalGKGSold : 0;
  const refPricePerKg = resolveRefPrice(season?.ref_price_per_kg, avgPricePerKg);
  const { revenueEstimate: totalRevenueEstimate } = computeSeasonStock({
    harvestedGkg: totalGKG,
    soldGkg: totalGKGSold,
    salesRevenue: totalRevenue,
    refPrice: refPricePerKg,
    carry,
  });
  const { zakatKg, zakatRp } = getZakatSummary(
    totalGKG,
    resolveValuationPrice(avgPricePerKg, refPricePerKg)
  );

  const plotProfit = computePlotProfits({
    plots,
    expenses,
    harvests: income,
    sales,
    refPrice: refPricePerKg,
    zakatRp,
    carry,
  });

  const hppPerKg = totalGKG > 0 ? totalExpenses / totalGKG : 0;
  const netProfit = totalRevenueEstimate - totalExpenses - zakatRp;
  const roiPercent = totalExpenses > 0 ? (netProfit / totalExpenses) * 100 : 0;

  const actualByCat = new Map<string, number>();
  for (const e of expenses) {
    actualByCat.set(e.category, (actualByCat.get(e.category) ?? 0) + e.amount);
  }
  const budgetRows = budgets.map((b) => {
    const actual = actualByCat.get(b.category) ?? 0;
    return {
      category: b.category,
      budgetAmount: b.amount,
      actualAmount: actual,
      percentUsed: b.amount > 0 ? (actual / b.amount) * 100 : 0,
    };
  });

  const data: PdfReportData = {
    seasonCode,
    landSizeM2: season?.land_size_m2 ?? 0,
    refPricePerKg,
    exportedAt: new Date().toLocaleString('id-ID'),
    totals: {
      totalExpenses,
      totalGKP,
      totalGKG,
      totalRevenue,
      totalRevenueEstimate,
      totalGacongWeight,
      zakatKg,
      zakatRp,
      hppPerKg,
      netProfit,
      roiPercent,
    },
    budgets: budgetRows,
    debts: debts.map((d) => ({
      type: d.type,
      counterparty: d.counterparty,
      amount: d.amount,
      paidAmount: d.paid_amount,
      remaining: d.carried_to ? d.carried_remaining ?? 0 : getDebtBalance(d).remaining,
      carryNote: d.carried_to ? `Dibawa ke ${d.carried_to}` : d.carried_from ? `Dari ${d.carried_from}` : undefined,
      dueDate: d.due_date,
    })),
    plots: plots.map((p) => ({
      name: p.name,
      landSizeM2: p.land_size_m2,
      note: p.note,
    })),
    plotProfits: plotProfit.plots,
    openingGrain: plotProfit.opening,
    carry,
    activities: activities.map((a) => ({
      activityType: a.activity_type,
      title: a.title,
      date: a.date,
      note: a.note,
    })),
    expenses,
    harvests: income.map((i) => ({
      date: i.date,
      harvestMethod: i.harvest_method ?? 'mandiri',
      grainUnit: i.grain_unit ?? 'gkp',
      grossWeight: i.gross_weight ?? i.gkp_weight,
      gacongWeight: i.gacong_weight || 0,
      sharePercent: i.share_percent ?? 100,
      ownerShareWeight: i.owner_share_weight ?? 0,
      netGkp: i.net_gkp,
      gkgWeight: i.gkg_weight,
    })),
    sales: sales.map((s) => ({
      gkgSold: s.gkg_sold,
      pricePerKg: s.price_per_kg,
      totalRevenue: s.total_revenue,
      buyerName: s.buyer_name,
      date: s.date,
    })),
  };

  const html = buildReportHtml(data);
  const { uri } = await Print.printToFileAsync({ html, base64: false });
  const fileName = `SawahArtha_Laporan_${seasonCode.replace(/[^A-Za-z0-9_-]/g, '_')}_${toLocalDateString()}.pdf`;
  return { uri, fileName };
}

/** Generate then share (save-to-files / print via share sheet). */
export async function sharePdfReport(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<void> {
  const { uri, fileName } = await buildPdfReport(db, seasonCode);
  await shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle: `Simpan / Cetak Laporan ${seasonCode}`,
    UTI: 'com.adobe.pdf',
  });
}

export const pdfSupported = Platform.OS === 'android' || Platform.OS === 'ios';
