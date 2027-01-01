/**
 * Unit tests for date formatting (jurnal kegiatan tani)
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, toLocalDateString, isValidDateString, addDays, buildMonthGrid } from './dateUtil';

describe('formatDate', () => {
  it('memformat ISO date menjadi format id-ID', () => {
    const out = formatDate('2026-08-08');
    assert.equal(out, '8 Agu 2026');
  });

  it('menangani tanggal dengan angka bulan dua digit', () => {
    const out = formatDate('2026-12-25');
    assert.equal(out, '25 Des 2026');
  });

  it('mengembalikan string asli jika format tidak valid', () => {
    assert.equal(formatDate('not-a-date'), 'not-a-date');
    assert.equal(formatDate(''), '');
  });
});

describe('toLocalDateString', () => {
  it('memakai tanggal lokal, termasuk sebelum pukul 07.00 WIB', () => {
    assert.equal(toLocalDateString(new Date(2027, 0, 5, 5, 30)), '2027-01-05');
    assert.equal(toLocalDateString(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
  });
});

describe('isValidDateString', () => {
  it('hanya menerima tanggal kalender nyata', () => {
    assert.equal(isValidDateString('2027-02-28'), true);
    assert.equal(isValidDateString('2027-02-30'), false);
    assert.equal(isValidDateString('2027-2-3'), false);
    assert.equal(isValidDateString(''), false);
  });
});

describe('kalender', () => {
  it('addDays melewati batas bulan dan tahun', () => {
    assert.equal(addDays('2027-01-01', -1), '2026-12-31');
    assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  });

  it('buildMonthGrid mulai hari Senin dan memuat semua tanggal', () => {
    const weeks = buildMonthGrid(2027, 0); // 1 Jan 2027 = Jumat
    assert.equal(weeks[0].indexOf('2027-01-01'), 4);
    assert.ok(weeks.every((w) => w.length === 7));
    assert.equal(weeks.flat().filter(Boolean).length, 31);
    assert.equal(buildMonthGrid(2027, 1)[0][0], '2027-02-01'); // Senin, tanpa sel kosong
  });
});
