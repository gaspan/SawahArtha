import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { useSeason } from '../context/SeasonContext';
import {
  getDebts,
  isOverdue,
  addDebt as addDebtDB,
  addPayment as addPaymentDB,
  updateDebt as updateDebtDB,
  deleteDebt as deleteDebtDB,
  sumDebts,
  type SeasonDebt,
  type DebtTotals,
  type DebtInput,
  type DebtPayment,
} from '../database/debtService';

interface UseDebtsReturn {
  debts: SeasonDebt[];
  totalLoanIn: number;
  totalLoanOut: number;
  loanInTotals: DebtTotals;
  loanOutTotals: DebtTotals;
  overdueCount: number;
  isLoading: boolean;
  addDebt: (debt: Omit<DebtInput, 'season_code'>) => Promise<void>;
  updateDebt: (id: number, debt: Required<Omit<DebtInput, 'season_code'>>) => Promise<void>;
  addPayment: (debtId: number, amount: number, paymentDate: string, note?: string) => Promise<void>;
  deleteDebt: (id: number) => Promise<void>;
  refreshDebts: () => Promise<void>;
}

export function useDebts(): UseDebtsReturn {
  const db = useSQLiteContext();
  const { selectedSeason } = useSeason();
  const [debts, setDebts] = useState<SeasonDebt[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refreshDebts = useCallback(async () => {
    try {
      setDebts(await getDebts(db, selectedSeason));
    } catch (error) {
      console.error('Error fetching debts:', error);
    } finally {
      setIsLoading(false);
    }
  }, [db, selectedSeason]);

  useEffect(() => {
    refreshDebts();
  }, [refreshDebts]);

  const addDebt = useCallback(
    async (debt: Omit<DebtInput, 'season_code'>) => {
      await addDebtDB(db, { ...debt, season_code: selectedSeason });
      await refreshDebts();
    },
    [db, selectedSeason, refreshDebts],
  );

  const updateDebt = useCallback(
    async (id: number, debt: Required<Omit<DebtInput, 'season_code'>>) => {
      await updateDebtDB(db, id, debt);
      await refreshDebts();
    },
    [db, refreshDebts],
  );

  const addPayment = useCallback(
    async (debtId: number, amount: number, paymentDate: string, note?: string) => {
      await addPaymentDB(db, debtId, amount, paymentDate, note);
      await refreshDebts();
    },
    [db, refreshDebts],
  );

  const deleteDebt = useCallback(
    async (id: number) => {
      await deleteDebtDB(db, id);
      await refreshDebts();
    },
    [db, refreshDebts],
  );

  const loanIn = useMemo(() => debts.filter((d) => d.type === 'loan_in'), [debts]);
  const loanOut = useMemo(() => debts.filter((d) => d.type === 'loan_out'), [debts]);
  const loanInTotals = useMemo(() => sumDebts(loanIn), [loanIn]);
  const loanOutTotals = useMemo(() => sumDebts(loanOut), [loanOut]);
  const totalLoanIn = useMemo(() => loanIn.reduce((t, d) => t + d.amount, 0), [loanIn]);
  const totalLoanOut = useMemo(() => loanOut.reduce((t, d) => t + d.amount, 0), [loanOut]);
  const overdueCount = debts.filter((d) => !d.is_settled && !d.carried_to && isOverdue(d.due_date)).length;

  return {
    debts,
    totalLoanIn,
    totalLoanOut,
    loanInTotals,
    loanOutTotals,
    overdueCount,
    isLoading,
    addDebt,
    updateDebt,
    addPayment,
    deleteDebt,
    refreshDebts,
  };
}
