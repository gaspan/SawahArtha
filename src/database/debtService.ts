import { type SQLiteDatabase } from 'expo-sqlite';
import { toLocalDateString } from '../utils/dateUtil';

export interface DebtInput {
  season_code: string;
  type: 'loan_in' | 'loan_out';
  counterparty: string;
  amount: number;
  interest_rate?: number;
  due_date?: string | null;
  note?: string | null;
  /** YYYY-MM-DD; default hari ini. Bunga dihitung mulai tanggal ini. */
  date?: string;
}

export interface Debt {
  id: number;
  season_code: string;
  type: 'loan_in' | 'loan_out';
  counterparty: string;
  amount: number;
  paid_amount: number;
  interest_rate: number;
  due_date: string | null;
  note: string | null;
  date: string;
  is_settled: number;
}

/** Hutang dilihat dari satu musim; satu catatan bisa dibawa melewati beberapa musim. */
export interface SeasonDebt extends Debt {
  /** Musim asal bila dibawa masuk ke musim ini */
  carried_from: string | null;
  /** Musim tujuan bila sudah dibawa keluar dari musim ini */
  carried_to: string | null;
  /** Sisa tagihan saat dibawa keluar */
  carried_remaining: number | null;
  /** Cicilan yang dibayar selama musim ini */
  paid_in_season: number;
}

export interface DebtPayment {
  id: number;
  debt_id: number;
  amount: number;
  payment_date: string;
  note: string | null;
}

/** Pokok + bunga sederhana per bulan kalender, dibulatkan ke rupiah agar bisa dilunasi pas. */
export function computeTotalWithInterest(
  principal: number,
  interestRate: number,
  startDate: string,
  asOf: string = toLocalDateString(),
): number {
  if (interestRate <= 0) return principal;
  const months = Math.max(0, monthsBetween(startDate, asOf));
  const monthlyRate = interestRate / 100 / 12;
  return Math.round(principal + principal * monthlyRate * months);
}

export function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  if (!fy || !fm || !ty || !tm) return 0;
  return (ty - fy) * 12 + (tm - fm);
}

type DebtBalanceInput = Pick<
  Debt,
  'amount' | 'paid_amount' | 'interest_rate' | 'date' | 'is_settled'
>;

/** Total tagihan (pokok + bunga) dan sisanya. Hutang lunas tidak lagi berbunga. */
export function getDebtBalance(
  debt: DebtBalanceInput,
  asOf: string = toLocalDateString(),
): { totalOwed: number; interest: number; remaining: number } {
  const totalOwed = debt.is_settled
    ? Math.max(debt.amount, debt.paid_amount)
    : computeTotalWithInterest(debt.amount, debt.interest_rate, debt.date, asOf);
  return {
    totalOwed,
    interest: totalOwed - debt.amount,
    remaining: debt.is_settled ? 0 : Math.max(0, totalOwed - debt.paid_amount),
  };
}

export interface DebtTotals {
  principal: number;
  paid: number;
  remaining: number;
}

/**
 * Total untuk posisi kas satu musim. Uang pinjaman yang dibawa masuk sudah diterima di
 * musim asalnya, jadi pokoknya tidak dihitung lagi sebagai kas masuk.
 */
export function sumDebts(
  debts: (DebtBalanceInput &
    Partial<Pick<SeasonDebt, 'carried_from' | 'carried_to' | 'carried_remaining' | 'paid_in_season'>>)[],
): DebtTotals {
  return debts.reduce<DebtTotals>(
    (t, d) => ({
      principal: t.principal + (d.carried_from ? 0 : d.amount),
      paid: t.paid + (d.paid_in_season ?? d.paid_amount),
      remaining: t.remaining + (d.carried_to ? d.carried_remaining ?? 0 : getDebtBalance(d).remaining),
    }),
    { principal: 0, paid: 0, remaining: 0 },
  );
}

export function isOverdue(dueDate: string | null): boolean {
  if (!dueDate) return false;
  const d = new Date(dueDate);
  if (isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  return d < today;
}

export async function addDebt(
  db: SQLiteDatabase,
  debt: DebtInput,
): Promise<number> {
  const result = await db.runAsync(
    `INSERT INTO debts (season_code, type, counterparty, amount, interest_rate, due_date, note, date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      debt.season_code,
      debt.type,
      debt.counterparty,
      debt.amount,
      debt.interest_rate ?? 0,
      debt.due_date || null,
      debt.note || null,
      debt.date ?? toLocalDateString(),
    ],
  );
  return result.lastInsertRowId;
}

/**
 * Status lunas dihitung ulang hanya bila nilai tagihannya berubah, per tanggal
 * cicilan terakhir, agar hutang yang sudah lunas tidak terbuka lagi karena edit nama/catatan.
 */
export async function updateDebt(
  db: SQLiteDatabase,
  id: number,
  input: Required<Omit<DebtInput, 'season_code'>>,
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const current = await db.getFirstAsync<Debt>('SELECT * FROM debts WHERE id = ?', [id]);
    if (!current) throw new Error('Catatan hutang tidak ditemukan.');

    let isSettled = current.is_settled;
    const billChanged =
      current.amount !== input.amount ||
      current.interest_rate !== input.interest_rate ||
      current.date !== input.date;
    if (billChanged) {
      const last = await db.getFirstAsync<{ date: string | null }>(
        'SELECT MAX(payment_date) AS date FROM debt_payments WHERE debt_id = ?',
        [id],
      );
      const { remaining } = getDebtBalance(
        { ...input, paid_amount: current.paid_amount, is_settled: 0 },
        last?.date ?? undefined,
      );
      isSettled = current.paid_amount > 0 && remaining <= 0 ? 1 : 0;
    }

    await db.runAsync(
      `UPDATE debts SET type = ?, counterparty = ?, amount = ?, interest_rate = ?, due_date = ?,
        note = ?, date = ?, is_settled = ? WHERE id = ?`,
      [
        input.type,
        input.counterparty,
        input.amount,
        input.interest_rate,
        input.due_date || null,
        input.note || null,
        input.date,
        isSettled,
        id,
      ],
    );
  });
}

/** Hutang yang dicatat di musim ini maupun yang dibawa masuk dari musim lain. */
export async function getDebts(
  db: SQLiteDatabase,
  seasonCode: string,
): Promise<SeasonDebt[]> {
  // Cicilan tanpa season_code dibayar di musim asal hutangnya.
  return db.getAllAsync<SeasonDebt>(
    `SELECT d.*, ci.from_season AS carried_from, co.to_season AS carried_to, co.remaining AS carried_remaining,
       CASE WHEN d.season_code = ?1
         THEN d.paid_amount - COALESCE((SELECT SUM(amount) FROM debt_payments p
           WHERE p.debt_id = d.id AND p.season_code <> ?1), 0)
         ELSE COALESCE((SELECT SUM(amount) FROM debt_payments p
           WHERE p.debt_id = d.id AND p.season_code = ?1), 0)
       END AS paid_in_season
     FROM debts d
     LEFT JOIN debt_carryovers ci ON ci.debt_id = d.id AND ci.to_season = ?1
     LEFT JOIN debt_carryovers co ON co.debt_id = d.id AND co.from_season = ?1
     WHERE d.season_code = ?1 OR ci.id IS NOT NULL
     GROUP BY d.id
     ORDER BY d.date DESC, d.id DESC`,
    [seasonCode],
  );
}

export async function addPayment(
  db: SQLiteDatabase,
  debtId: number,
  amount: number,
  paymentDate: string,
  note?: string | null,
): Promise<void> {
  if (amount <= 0) throw new Error('Jumlah pembayaran harus > 0');

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO debt_payments (debt_id, amount, payment_date, note, season_code)
       VALUES (?, ?, ?, ?, (SELECT to_season FROM debt_carryovers WHERE debt_id = ? ORDER BY id DESC LIMIT 1))`,
      [debtId, amount, paymentDate, note || null, debtId],
    );

    await db.runAsync(
      'UPDATE debts SET paid_amount = paid_amount + ? WHERE id = ?',
      [amount, debtId],
    );

    const debt = await db.getFirstAsync<Debt>(
      'SELECT * FROM debts WHERE id = ?',
      [debtId],
    );
    if (debt && getDebtBalance(debt, paymentDate).remaining <= 0) {
      await db.runAsync(
        'UPDATE debts SET is_settled = 1 WHERE id = ?',
        [debtId],
      );
    }
  });
}

export async function getDebtPayments(
  db: SQLiteDatabase,
  debtId: number,
): Promise<DebtPayment[]> {
  return db.getAllAsync<DebtPayment>(
    'SELECT * FROM debt_payments WHERE debt_id = ? ORDER BY payment_date DESC, id DESC',
    [debtId],
  );
}

export async function deleteDebt(
  db: SQLiteDatabase,
  id: number,
): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM debt_payments WHERE debt_id = ?', [id]);
    await db.runAsync('DELETE FROM debt_carryovers WHERE debt_id = ?', [id]);
    await db.runAsync('DELETE FROM debts WHERE id = ?', [id]);
  });
}
