/**
 * Expense database service
 * All queries filter by season_code for data isolation
 */
import { type SQLiteDatabase } from 'expo-sqlite';
import { toLocalDateString } from '../utils/dateUtil';

export interface Expense {
  id: number;
  title: string;
  description: string | null;
  amount: number;
  category: string;
  season_code: string;
  date: string;
  is_paid: number;
  vendor_name: string | null;
  payment_date: string | null;
  plot_id: number | null;
  has_receipt?: number;
}

export interface ExpenseInput {
  title: string;
  description: string;
  amount: number;
  category: string;
  season_code: string;
  /** YYYY-MM-DD; default hari ini */
  date?: string;
  is_paid?: number;
  vendor_name?: string;
  plot_id?: number | null;
  receipt_image_uri?: string | null;
  receipt_raw_text?: string | null;
}

/** Edit selalu mengirim semua kolom yang bisa diubah, supaya tidak ada yang terhapus diam-diam. */
export type ExpenseUpdate = Required<
  Pick<
    ExpenseInput,
    'title' | 'description' | 'amount' | 'category' | 'vendor_name' | 'is_paid' | 'plot_id' | 'date'
  >
>;

export interface CategoryTotal {
  category: string;
  total: number;
}

export async function getAllExpenses(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<Expense[]> {
  return db.getAllAsync<Expense>(
    'SELECT * FROM expenses WHERE season_code = ? ORDER BY date DESC, id DESC',
    [seasonCode]
  );
}

export const EXPENSES_PAGE_SIZE = 10;

export async function getExpensesPaginated(
  db: SQLiteDatabase,
  seasonCode: string,
  category: string | null,
  limit: number,
  offset: number
): Promise<Expense[]> {
  if (category) {
    return db.getAllAsync<Expense>(
      'SELECT * FROM expenses WHERE season_code = ? AND category = ? ORDER BY date DESC, id DESC LIMIT ? OFFSET ?',
      [seasonCode, category, limit, offset]
    );
  }
  return db.getAllAsync<Expense>(
    'SELECT * FROM expenses WHERE season_code = ? ORDER BY date DESC, id DESC LIMIT ? OFFSET ?',
    [seasonCode, limit, offset]
  );
}

export async function countExpenses(
  db: SQLiteDatabase,
  seasonCode: string,
  category: string | null
): Promise<number> {
  const result = category
    ? await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM expenses WHERE season_code = ? AND category = ?',
        [seasonCode, category]
      )
    : await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM expenses WHERE season_code = ?',
        [seasonCode]
      );
  return result?.count ?? 0;
}

export async function addExpense(
  db: SQLiteDatabase,
  expense: ExpenseInput
): Promise<number> {
  const hasReceipt = expense.receipt_image_uri ? 1 : 0;
  const result = await db.runAsync(
    'INSERT INTO expenses (title, description, amount, category, season_code, date, is_paid, vendor_name, plot_id, has_receipt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      expense.title,
      expense.description || '',
      expense.amount,
      expense.category,
      expense.season_code,
      expense.date ?? toLocalDateString(),
      expense.is_paid ?? 1,
      expense.vendor_name || null,
      expense.plot_id ?? null,
      hasReceipt,
    ]
  );
  const expenseId = result.lastInsertRowId;
  if (expense.receipt_image_uri) {
    await db.runAsync(
      'INSERT INTO receipt_images (expense_id, image_uri, ocr_raw_text) VALUES (?, ?, ?)',
      [expenseId, expense.receipt_image_uri, expense.receipt_raw_text ?? null]
    );
  }
  return expenseId;
}

/** Hapus pengeluaran beserta catatan notanya; mengembalikan URI foto yang harus dihapus. */
export async function deleteExpense(
  db: SQLiteDatabase,
  id: number
): Promise<string[]> {
  const receipts = await db.getAllAsync<{ image_uri: string }>(
    'SELECT image_uri FROM receipt_images WHERE expense_id = ?',
    [id]
  );
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM receipt_images WHERE expense_id = ?', [id]);
    await db.runAsync('DELETE FROM expenses WHERE id = ?', [id]);
  });
  return receipts.map((r) => r.image_uri);
}

export async function updateExpense(
  db: SQLiteDatabase,
  id: number,
  expense: ExpenseUpdate
): Promise<void> {
  await db.runAsync(
    `UPDATE expenses SET
      title = ?, description = ?, amount = ?, category = ?, vendor_name = ?, plot_id = ?, date = ?,
      payment_date = CASE WHEN ? = 0 THEN NULL WHEN is_paid = 0 THEN ? ELSE payment_date END,
      is_paid = ?
    WHERE id = ?`,
    [
      expense.title,
      expense.description || '',
      expense.amount,
      expense.category,
      expense.vendor_name || null,
      expense.plot_id ?? null,
      expense.date,
      expense.is_paid,
      toLocalDateString(),
      expense.is_paid,
      id,
    ]
  );
}

export async function getExpensesByCategory(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<CategoryTotal[]> {
  return db.getAllAsync<CategoryTotal>(
    'SELECT category, SUM(amount) as total FROM expenses WHERE season_code = ? GROUP BY category ORDER BY total DESC',
    [seasonCode]
  );
}

export async function getTotalExpenses(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<number> {
  const result = await db.getFirstAsync<{ total: number | null }>(
    'SELECT SUM(amount) as total FROM expenses WHERE season_code = ?',
    [seasonCode]
  );
  return result?.total ?? 0;
}

export async function markExpensePaid(
  db: SQLiteDatabase,
  id: number,
  paymentDate: string
): Promise<void> {
  await db.runAsync(
    'UPDATE expenses SET is_paid = 1, payment_date = ? WHERE id = ?',
    [paymentDate, id]
  );
}

export async function getUnpaidExpenses(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<Expense[]> {
  return db.getAllAsync<Expense>(
    'SELECT * FROM expenses WHERE season_code = ? AND is_paid = 0 ORDER BY date DESC, id DESC',
    [seasonCode]
  );
}

export async function getTotalUnpaidExpenses(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<number> {
  const result = await db.getFirstAsync<{ total: number | null }>(
    'SELECT SUM(amount) as total FROM expenses WHERE season_code = ? AND is_paid = 0',
    [seasonCode]
  );
  return result?.total ?? 0;
}

export async function getTotalExpensesPaid(
  db: SQLiteDatabase,
  seasonCode: string
): Promise<number> {
  const result = await db.getFirstAsync<{ total: number | null }>(
    'SELECT SUM(amount) as total FROM expenses WHERE season_code = ? AND is_paid = 1',
    [seasonCode]
  );
  return result?.total ?? 0;
}
