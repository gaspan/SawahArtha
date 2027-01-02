/**
 * Tes daftar merek pengguna: simpan, ubah, hapus, bahan terlarang, dan restore.
 * Nama merek di sini karangan; data merek asli tidak boleh masuk repo.
 * Run: npm test
 */
import { resetDevice } from '../utils/nativeStubs';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { type SQLiteDatabase } from 'expo-sqlite';
import { openTestDb } from './testDb';
import { deleteBrand, getBrands, saveBrand, type BrandInput } from './brandService';
import { buildBackupData, restoreFromBackup } from '../utils/jsonBackup';
import { BLOCKED_INGREDIENTS, BRAND_TARGETS, PADDY_PROBLEMS, findBlockedIngredient } from '../utils/paddyProblems';

const input = (more: Partial<BrandInput> = {}): BrandInput => ({
  name: 'Contoh A', activeIngredient: 'zat uji 10%', targets: ['blas', 'tikus'], registrationNo: null, note: null, ...more,
});
let db: SQLiteDatabase;

beforeEach(async () => {
  resetDevice();
  db = await openTestDb();
});

it('daftar merek kosong saat app baru dipasang', async () => {
  assert.deepEqual(await getBrands(db), []);
});

it('menyimpan, mengurutkan, mengubah, dan menghapus merek', async () => {
  await saveBrand(db, input({ name: 'contoh b' }));
  await saveBrand(db, input({ registrationNo: 'RI. 1', note: 'x' }));
  const [a, b] = await getBrands(db);
  assert.deepEqual([a.name, b.name], ['Contoh A', 'contoh b']);
  assert.deepEqual(a.targets, ['blas', 'tikus']);

  await saveBrand(db, input({ name: 'Contoh C', targets: ['kresek'] }), a.id);
  await deleteBrand(db, b.id);
  const [c, ...rest] = await getBrands(db);
  assert.equal(rest.length, 0);
  assert.equal(c.id, a.id);
  assert.deepEqual([c.name, c.targets, c.registration_no, c.note], ['Contoh C', ['kresek'], null, null]);
});

describe('bahan terlarang', () => {
  it('dikenali walau ditulis dengan kadar, awalan, campuran, atau huruf besar', () => {
    assert.equal(findBlockedIngredient('Klorpirifos 200 g/l'), 'klorpirifos');
    assert.equal(findBlockedIngredient('zat uji 10% + LAMDA SIHALOTRIN 50 g/l'), 'sihalotrin');
    assert.equal(findBlockedIngredient('alfa-sipermetrin'), 'sipermetrin');
    for (const name of BLOCKED_INGREDIENTS) assert.ok(findBlockedIngredient(name));
  });

  it('tidak menolak bahan aktif yang disarankan app', () => {
    for (const p of PADDY_PROBLEMS) for (const a of p.activeIngredients) assert.equal(findBlockedIngredient(a), undefined, a);
  });
});

it('tungro tidak bisa jadi sasaran merek, karena virusnya tidak ada obatnya', () => {
  assert.ok(!BRAND_TARGETS.some((p) => p.key === 'tungro' || p.key === 'asem_aseman'));
  assert.equal(BRAND_TARGETS.length, PADDY_PROBLEMS.length - 2);
});

describe('backup & restore merek', () => {
  it('pulih di HP baru, aman diulang, dan tidak menimpa perubahan', async () => {
    await saveBrand(db, input());
    const payload = await buildBackupData(db);
    const other = await openTestDb();
    await restoreFromBackup(other, payload);
    await saveBrand(other, input({ name: 'Diubah' }), (await getBrands(other))[0].id);
    await restoreFromBackup(other, payload);
    assert.deepEqual((await getBrands(other)).map((b) => b.name), ['Diubah']);
  });

  it('mengisi merek lebih dulu tidak menghalangi pemulihan musim di HP baru', async () => {
    await db.execAsync(`UPDATE seasons SET is_active = 0; INSERT INTO seasons (season_code, is_active) VALUES ('UJI', 1)`);
    const payload = await buildBackupData(db);
    const other = await openTestDb();
    await saveBrand(other, input());
    await restoreFromBackup(other, payload);
    const active = await other.getFirstAsync<{ season_code: string }>('SELECT season_code FROM seasons WHERE is_active = 1');
    assert.equal(active?.season_code, 'UJI');
    assert.equal((await getBrands(other)).length, 1);
  });

  it('backup lama tanpa daftar merek tetap bisa dipulihkan', async () => {
    const payload = await buildBackupData(db);
    delete payload.data.pesticide_brands;
    await saveBrand(db, input());
    await restoreFromBackup(db, payload);
    assert.equal((await getBrands(db)).length, 1);
  });
});
