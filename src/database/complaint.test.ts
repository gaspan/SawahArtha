/**
 * Tes keluhan tanaman: simpan, ubah, hapus, kaitan umur tanaman, pengingat, dan restore.
 * Run: npm test
 */
import { device, resetDevice } from '../utils/nativeStubs';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { type SQLiteDatabase } from 'expo-sqlite';
import { openTestDb } from './testDb';
import {
  deleteComplaint, getComplaints, plantingFor, saveComplaint, updateComplaint, type ComplaintInput,
} from './complaintService';
import { addPlot, deletePlot, getPlots } from './plotService';
import { setSetting, SETTING_KEYS } from './settingsService';
import { syncScheduledNotifications } from '../services/notificationService';
import { computeComplaintNotifications } from '../utils/notificationCore';
import { buildBackupData, restoreFromBackup } from '../utils/jsonBackup';
import { addDays, toLocalDateString } from '../utils/dateUtil';

const S = 'MT-2026-1';
const today = toLocalDateString();
const input = (more: Partial<ComplaintInput> = {}): ComplaintInput => ({
  plotId: null, date: today, symptoms: ['wereng_pangkal', 'melingkar'], note: null, photos: [], ...more,
});
let db: SQLiteDatabase;

beforeEach(async () => {
  resetDevice();
  db = await openTestDb();
});

describe('penyimpanan keluhan', () => {
  it('menyimpan gejala dan foto, lalu mengubahnya tanpa kehilangan status', async () => {
    const id = await saveComplaint(db, S, input({ photos: ['file:///a.jpg', 'file:///b.jpg'] }));
    await updateComplaint(db, id, { problem_key: 'wereng_coklat', status: 'ditangani', recheck_date: addDays(today, 5) });
    assert.equal(
      await saveComplaint(db, S, input({ symptoms: [], note: 'x', photos: ['file:///b.jpg', 'file:///c.jpg'] }), id),
      id
    );
    const [c, ...rest] = await getComplaints(db, S);
    assert.equal(rest.length, 0);
    assert.deepEqual(c.symptoms, []);
    assert.deepEqual(c.photos, ['file:///b.jpg', 'file:///c.jpg']);
    assert.equal(c.status, 'ditangani');
    assert.equal(c.problem_key, 'wereng_coklat');
  });

  it('yang selesai ada di bawah; musim lain tidak ikut', async () => {
    const done = await saveComplaint(db, S, input());
    const open = await saveComplaint(db, S, input({ date: addDays(today, -9) }));
    await saveComplaint(db, 'LAIN', input({ photos: ['file:///z.jpg'] }));
    await updateComplaint(db, done, { status: 'selesai' });
    assert.deepEqual((await getComplaints(db, S)).map((c) => c.id), [open, done]);
  });

  it('hapus keluhan ikut menghapus fotonya; hapus petak tidak menghapus keluhan', async () => {
    await addPlot(db, S, { name: 'Utara', landSizeM2: 1000 } as never);
    const [plot] = await getPlots(db, S);
    const id = await saveComplaint(db, S, input({ plotId: plot.id, photos: ['file:///a.jpg'] }));
    await deletePlot(db, plot.id);
    assert.equal((await getComplaints(db, S))[0].plot_id, null);
    await deleteComplaint(db, id);
    assert.equal((await db.getAllAsync('SELECT * FROM complaint_photos')).length, 0);
  });
});

it('plantingFor: petak sendiri, lalu semua lahan, dan hanya yang sudah ditanam', () => {
  const p = (id: number, plot_id: number | null, planting_date: string) => ({ id, plot_id, planting_date }) as never;
  const all = [p(1, null, '2026-06-01'), p(2, 7, '2026-06-10'), p(3, 7, '2026-09-01')];
  const id = (plot: number | null, date: string, list = all) => plantingFor(list, plot, date)?.id;
  assert.equal(id(7, '2026-07-01'), 2);
  assert.equal(id(8, '2026-07-01'), 1);
  assert.equal(id(7, '2026-05-01'), undefined);
  assert.equal(id(8, '2026-07-01', [all[1]]), undefined);
  assert.equal(id(null, '2026-07-01', [all[1]]), 2);
});

describe('pengingat cek ulang', () => {
  it('pukul 07.00 pada harinya; yang terlewat pindah ke besok pagi', () => {
    const now = new Date('2026-07-10T07:00:00');
    const at = (recheck_date: string) =>
      computeComplaintNotifications([{ id: 1, problem: null, plot_name: null, recheck_date }], now)[0].triggerAt;
    assert.equal(at('2026-07-12').getTime(), new Date('2026-07-12T07:00:00').getTime());
    assert.equal(at('2026-07-10').getTime(), new Date('2026-07-11T07:00:00').getTime());
    assert.equal(at('2026-07-01').getTime(), new Date('2026-07-11T07:00:00').getTime());
  });

  it('terjadwal untuk keluhan terbuka di musim aktif, hilang setelah selesai', async () => {
    await db.runAsync('UPDATE seasons SET is_active = 0');
    await db.runAsync(`INSERT INTO seasons (season_code, is_active) VALUES ('UJI', 1)`);
    await db.runAsync('DELETE FROM budgets');
    await setSetting(db, SETTING_KEYS.notificationsEnabled, '1');
    const recheck = { problem_key: 'blas', recheck_date: addDays(today, 5) };
    const id = await saveComplaint(db, 'UJI', input());
    await updateComplaint(db, await saveComplaint(db, S, input()), recheck);
    await syncScheduledNotifications(db);
    assert.equal(device.scheduled.size, 0);

    await updateComplaint(db, id, recheck);
    await syncScheduledNotifications(db);
    assert.deepEqual([...device.scheduled.keys()], [`complaint_${id}`]);
    assert.match(device.scheduled.get(`complaint_${id}`).content.body, /Blas/);

    await updateComplaint(db, id, { status: 'selesai' });
    await syncScheduledNotifications(db);
    assert.equal(device.scheduled.size, 0);
  });
});

describe('backup & restore keluhan', () => {
  const photo = (n: string) => `file:///app/complaint_photos/${n}.jpg`;
  const backup = async (from: SQLiteDatabase, names: string[]) => ({
    ...(await buildBackupData(from)),
    files: Object.fromEntries(names.map((n) => [`${n}.jpg`, `isi-${n}`])),
  });

  it('pulih bersama foto dan petaknya di HP baru, dan aman diulang', async () => {
    await addPlot(db, S, { name: 'Utara', landSizeM2: 1000 } as never);
    const [plot] = await getPlots(db, S);
    await saveComplaint(db, S, input({ plotId: plot.id, photos: [photo('a'), photo('b')] }));
    const payload = await backup(db, ['a', 'b']);

    const other = await openTestDb();
    await restoreFromBackup(other, payload);
    await restoreFromBackup(other, payload);
    const list = await getComplaints(other, S);
    assert.equal(list.length, 1);
    assert.deepEqual(list[0].photos, [photo('a'), photo('b')]);
    assert.equal(list[0].plot_id, (await getPlots(other, S))[0].id);
    assert.equal(device.files.get(photo('b')), 'isi-b');
  });

  it('foto berbeda pada keluhan yang sama digabung, bukan dianggap sama', async () => {
    const id = await saveComplaint(db, S, input({ photos: [photo('a')] }));
    const first = await backup(db, ['a']);
    const other = await openTestDb();
    await restoreFromBackup(other, first);
    await saveComplaint(db, S, input({ photos: [photo('b')] }), id);
    await restoreFromBackup(other, await backup(db, ['b']));
    assert.deepEqual((await getComplaints(other, S))[0].photos, [photo('a'), photo('b')]);
  });
});
