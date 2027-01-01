/**
 * Unit tests hutang berbunga & posisi kas
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getDebtBalance, sumDebts } from './debtService';
import { computeCashPosition } from '../utils/cashPosition';

const debt = (over = {}) => ({
  amount: 1_000_000, paid_amount: 0, interest_rate: 12, date: '2026-01-10', is_settled: 0, ...over,
});

describe('getDebtBalance', () => {
  it('sisa mencakup bunga, jadi membayar pokok saja belum lunas', () => {
    const b = getDebtBalance(debt({ paid_amount: 1_000_000 }), '2026-07-10');
    assert.equal(b.totalOwed, 1_060_000);
    assert.equal(b.remaining, 60_000);
  });

  it('sisa selalu rupiah bulat sehingga bisa dilunasi pas', () => {
    const b = getDebtBalance(debt({ interest_rate: 10 }), '2026-02-10');
    assert.equal(b.remaining, 1_008_333);
  });

  it('hutang lunas tidak berbunga lagi', () => {
    const b = getDebtBalance(debt({ paid_amount: 1_060_000, is_settled: 1 }), '2030-01-01');
    assert.deepEqual(b, { totalOwed: 1_060_000, interest: 60_000, remaining: 0 });
  });

  it('tanpa bunga sama dengan pokok', () => {
    assert.equal(getDebtBalance(debt({ interest_rate: 0, paid_amount: 400_000 })).remaining, 600_000);
  });
});

describe('computeCashPosition', () => {
  const zero = {
    totalRevenuePaid: 0, totalRevenueUnpaid: 0, totalExpensesPaid: 0, totalExpensesUnpaid: 0,
    loanIn: 0, loanInPaid: 0, loanInRemaining: 0, loanOut: 0, loanOutPaid: 0, loanOutRemaining: 0, zakatRp: 0,
  };
  it('cicilan mengurangi kas; pinjaman tanpa bunga netral terhadap aset', () => {
    const t = sumDebts([debt({ interest_rate: 0, paid_amount: 400_000 })]);
    const r = computeCashPosition({ ...zero, loanIn: t.principal, loanInPaid: t.paid, loanInRemaining: t.remaining });
    assert.deepEqual(r, { kasBersih: 600_000, asetAkrual: 0 });
  });
  it('piutang mengurangi kas saat diberikan dan menambah saat diterima', () => {
    const r = computeCashPosition({ ...zero, loanOut: 500_000, loanOutPaid: 200_000, loanOutRemaining: 300_000 });
    assert.deepEqual(r, { kasBersih: -300_000, asetAkrual: 0 });
  });
});
