/**
 * Tes tanggal pilihan & edit lengkap transaksi/jurnal dengan skema asli.
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openTestDb } from './testDb';
import { addExpense, getAllExpenses, updateExpense } from './expenseService';
import { addSale, getAllSales, updateSale } from './salesService';
import { addIncome, getAllIncome, updateIncome } from './incomeService';
import { addActivity, getActivities, updateActivity } from './activityService';
import { addDebt, addPayment, getDebts, updateDebt } from './debtService';
import { toLocalDateString } from '../utils/dateUtil';

const S = 'MT-2026-1';

describe('pengeluaran', () => {
  const base = { title: 'Urea', description: '', amount: 1000, category: 'Pupuk' };

  it('memakai tanggal pilihan, atau hari ini bila kosong', async () => {
    const db = await openTestDb();
    await addExpense(db, { ...base, season_code: S, date: '2026-08-01' });
    await addExpense(db, { ...base, season_code: S });
    assert.deepEqual((await getAllExpenses(db, S)).map((e) => e.date), [toLocalDateString(), '2026-08-01']);
  });

  it('edit mengubah semua kolom dan menjaga tanggal bayar', async () => {
    const db = await openTestDb();
    const id = await addExpense(db, { ...base, season_code: S, is_paid: 0 });
    const edit = { ...base, title: 'NPK', vendor_name: 'Toko A', plot_id: 3, date: '2026-07-02' };
    const read = async () => (await getAllExpenses(db, S))[0];

    await updateExpense(db, id, { ...edit, is_paid: 1 });
    let e = await read();
    assert.deepEqual([e.title, e.vendor_name, e.plot_id, e.date, e.is_paid], ['NPK', 'Toko A', 3, '2026-07-02', 1]);
    assert.equal(e.payment_date, toLocalDateString());

    await db.runAsync("UPDATE expenses SET payment_date = '2026-07-09'");
    await updateExpense(db, id, { ...edit, is_paid: 1 });
    assert.equal((await read()).payment_date, '2026-07-09');

    await updateExpense(db, id, { ...edit, is_paid: 0 });
    e = await read();
    assert.deepEqual([e.is_paid, e.payment_date], [0, null]);
  });
});

it('penjualan: edit lengkap', async () => {
  const db = await openTestDb();
  const id = await addSale(db, { season_code: S, gkg_sold: 10, price_per_kg: 5, total_revenue: 50, date: '2026-08-01' });
  await updateSale(db, id, {
    gkg_sold: 20, price_per_kg: 6, total_revenue: 120, is_paid: 0, buyer_name: 'Budi', note: 'x', plot_id: null, date: '2026-08-03',
  });
  const [s] = await getAllSales(db, S);
  assert.deepEqual(
    [s.gkg_sold, s.total_revenue, s.is_paid, s.buyer_name, s.note, s.date], [20, 120, 0, 'Budi', 'x', '2026-08-03']);
});

it('panen: edit lengkap', async () => {
  const db = await openTestDb();
  const input = {
    gkp_weight: 1000, gkg_weight: 800, gacong_type: 'berat', gacong_input: 0, gacong_weight: 0, net_gkp: 1000,
    harvest_method: 'mandiri' as const, grain_unit: 'gkp' as const, gross_weight: 1000, share_percent: 100,
    owner_share_weight: 0, plot_id: null, date: '2026-08-01',
  };
  const id = await addIncome(db, { ...input, season_code: S });
  const edit = { ...input, harvest_method: 'maro' as const, share_percent: 50, net_gkp: 500, owner_share_weight: 500, gkg_weight: 400, date: '2026-08-05' };
  await updateIncome(db, id, edit);
  const [{ id: _id, season_code: _s, ...row }] = await getAllIncome(db, S);
  assert.deepEqual(row, edit);
});

it('jurnal: edit lengkap', async () => {
  const db = await openTestDb();
  await addActivity(db, S, { activityType: 'Tanam', title: 'Bibit', date: '2026-06-01', note: 'a' });
  const [{ id }] = await getActivities(db, S);
  await updateActivity(db, id, { activityType: 'Pupuk', title: 'Urea', date: '2026-06-15' });
  const [a] = await getActivities(db, S);
  assert.deepEqual([a.activity_type, a.title, a.date, a.note], ['Pupuk', 'Urea', '2026-06-15', null]);
});

describe('hutang: edit', () => {
  const input = { type: 'loan_in' as const, counterparty: 'Budi', amount: 1000, interest_rate: 0, due_date: '', note: '', date: '2026-01-10' };
  const setup = async (paid: number) => {
    const db = await openTestDb();
    const id = await addDebt(db, { ...input, season_code: S });
    await addPayment(db, id, paid, '2026-02-10');
    return { db, id, settled: async () => (await getDebts(db, S))[0].is_settled };
  };

  it('menaikkan nominal membuka lagi hutang lunas; menurunkannya melunasi', async () => {
    const { db, id, settled } = await setup(1000);
    assert.equal(await settled(), 1);
    await updateDebt(db, id, { ...input, amount: 1500 });
    assert.equal(await settled(), 0);
    await updateDebt(db, id, { ...input, amount: 900 });
    assert.equal(await settled(), 1);
  });

  it('edit nama tidak mengubah status lunas (termasuk hutang berbunga lama)', async () => {
    const { db, id, settled } = await setup(1000);
    await db.runAsync('UPDATE debts SET interest_rate = 12');
    await updateDebt(db, id, { ...input, interest_rate: 12, counterparty: 'Pak Budi' });
    assert.equal(await settled(), 1);
  });
});
