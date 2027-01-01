/**
 * Posisi kas & akrual satu musim (pure — unit-testable).
 */
export interface CashPositionInput {
  totalRevenuePaid: number;
  totalRevenueUnpaid: number;
  totalExpensesPaid: number;
  totalExpensesUnpaid: number;
  loanIn: number;
  loanInPaid: number;
  loanInRemaining: number;
  loanOut: number;
  loanOutPaid: number;
  loanOutRemaining: number;
  zakatRp: number;
}

export function computeCashPosition(p: CashPositionInput): { kasBersih: number; asetAkrual: number } {
  const kasMasuk = p.totalRevenuePaid + p.loanIn + p.loanOutPaid;
  const kasKeluar = p.totalExpensesPaid + p.zakatRp + p.loanInPaid + p.loanOut;
  const kasBersih = kasMasuk - kasKeluar;
  const asetAkrual =
    kasBersih + p.totalRevenueUnpaid + p.loanOutRemaining - p.totalExpensesUnpaid - p.loanInRemaining;
  return { kasBersih, asetAkrual };
}
