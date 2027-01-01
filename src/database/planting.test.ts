/**
 * Tes kalender tanam: jadwal, kaitan dengan jurnal, pengingat, dan restore.
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openTestDb } from './testDb';
import {
  addPlanting, deletePlanting, getPlantings, setTaskSkipped, updatePlanting,
} from './plantingService';
import { addActivity, deleteActivity, getActivities, updateActivity } from './activityService';
import { addPlot, deletePlot, getPlots } from './plotService';
import { getPlantingDate } from './diaryService';
import { buildSchedule, estimateHarvestDate } from '../utils/plantingSchedule';
import { computeFarmNotifications } from '../utils/notificationCore';
import { BACKUP_TABLES, ensureRowUids, restorePayload } from '../utils/restoreCore';
import { addDays, daysBetween, toLocalDateString } from '../utils/dateUtil';

const S = 'MT-2026-1';
const today = toLocalDateString();
const plan = { id: 1, planting_date: '2026-06-01', maturity_days: 120, seedling_age: 21, skipped_tasks: '' };
const input = { plot_id: null, variety: 'Ciherang', planting_date: '2026-06-01', maturity_days: 120, seedling_age: 21 };
const status = (p: typeof plan, records: Parameters<typeof buildSchedule>[1], day: string) =>
  Object.fromEntries(buildSchedule(p, records, day).map((t) => [t.key, t.status]));

describe('buildSchedule', () => {
  it('panen = umur varietas dikurangi umur bibit, urut tanggal', () => {
    assert.equal(estimateHarvestDate(plan), '2026-09-08'); // 99 HST
    const tasks = buildSchedule(plan, [], '2026-06-01');
    assert.deepEqual(tasks.map((t) => t.startDate), tasks.map((t) => t.startDate).sort());
    const drain = tasks.find((t) => t.key === 'keringkan')!;
    assert.equal(daysBetween(drain.startDate, '2026-09-08'), 10);
  });

  it('status mengikuti tanggal, termasuk tepat di batas', () => {
    assert.equal(status(plan, [], '2026-06-07').pupuk_dasar, 'upcoming');
    assert.equal(status(plan, [], '2026-06-08').pupuk_dasar, 'due');
    assert.equal(status(plan, [], '2026-06-11').pupuk_dasar, 'due');
    assert.equal(status(plan, [], '2026-06-12').pupuk_dasar, 'late');
  });

  it('dicatat, dilewati, dan selesai panen', () => {
    const done = [{ planting_id: 1, task_key: 'pupuk_dasar', date: '2026-06-09' }];
    assert.equal(status(plan, done, '2026-07-01').pupuk_dasar, 'done');
    assert.equal(status({ ...plan, id: 2 }, done, '2026-07-01').pupuk_dasar, 'late');
    assert.equal(status({ ...plan, skipped_tasks: 'siang_1' }, [], '2026-07-01').siang_1, 'skipped');
    const harvested = [{ planting_id: 1, task_key: 'panen', date: '2026-09-05' }];
    assert.ok(!Object.values(status(plan, harvested, '2026-12-01')).includes('late'));
  });

  it('umur paling pendek tidak menaruh perawatan setelah panen', () => {
    const tasks = buildSchedule({ ...plan, maturity_days: 80, seedling_age: 40 }, [], '2026-06-01');
    assert.equal(tasks.at(-1)!.key, 'panen');
    assert.ok(tasks.every((t) => t.startDay <= 40));
  });
});

it('pengingat: hanya jadwal mendatang, digabung per hari', () => {
  const tasks = buildSchedule(plan, [], '2026-06-10').map((t) => ({ ...t, label: 'Ciherang' }));
  const res = computeFarmNotifications([...tasks, ...tasks], new Date('2026-06-10T08:00:00'));
  assert.equal(res[0].id, 'farm_2026-06-11');
  assert.equal(res[0].triggerAt.getHours(), 7);
  assert.match(res[0].title, /^2 jadwal/);
  assert.equal(new Set(res.map((r) => r.id)).size, res.length);
});

describe('kalender tanam di database', () => {
  it('membuat satu catatan Tanam dan memakai ulang yang sudah ada', async () => {
    const db = await openTestDb();
    await addActivity(db, S, { activityType: 'Tanam', title: 'Tanam bareng', date: '2026-06-01' });
    await addPlanting(db, S, input);
    let acts = await getActivities(db, S);
    assert.deepEqual(acts.map((a) => [a.title, a.task_key]), [['Tanam bareng', 'tanam']]);
    await addPlanting(db, S, { ...input, variety: 'IR64' });
    acts = await getActivities(db, S);
    assert.equal(acts.length, 2);
  });

  it('tanam di masa depan belum masuk jurnal; saat dicatat, jadwal mengikuti tanggal sebenarnya', async () => {
    const db = await openTestDb();
    await addPlanting(db, S, { ...input, planting_date: addDays(today, 5) });
    assert.equal((await getActivities(db, S)).length, 0);
    const [p] = await getPlantings(db, S);
    await addActivity(db, S, { activityType: 'Tanam', title: 'Tanam', date: today, task: { plantingId: p.id, key: 'tanam' } });
    assert.equal((await getPlantings(db, S))[0].planting_date, today);
    const [a] = await getActivities(db, S);
    await updateActivity(db, a.id, { activityType: 'Tanam', title: 'Tanam', date: addDays(today, -2) });
    assert.equal((await getPlantings(db, S))[0].planting_date, addDays(today, -2));
  });

  it('edit jadwal menggeser catatan Tanam; menghapus catatan membuka tugas lagi', async () => {
    const db = await openTestDb();
    await addPlanting(db, S, input);
    const [p] = await getPlantings(db, S);
    await updatePlanting(db, p, { ...input, planting_date: '2026-06-03' });
    const acts = await getActivities(db, S);
    assert.deepEqual(acts.map((a) => a.date), ['2026-06-03']);
    await deleteActivity(db, acts[0].id);
    const [again] = await getPlantings(db, S);
    assert.equal(buildSchedule(again, await getActivities(db, S), '2026-06-10')[0].status, 'late');
  });

  it('lewati lalu batal lewati', async () => {
    const db = await openTestDb();
    await addPlanting(db, S, input);
    const read = async () => (await getPlantings(db, S))[0];
    await setTaskSkipped(db, await read(), 'siang_1', true);
    await setTaskSkipped(db, await read(), 'siang_2', true);
    await setTaskSkipped(db, await read(), 'siang_1', false);
    assert.equal((await read()).skipped_tasks, 'siang_2');
  });

  it('hapus jadwal menyisakan jurnal; hapus petak menyisakan jadwal', async () => {
    const db = await openTestDb();
    await addPlot(db, S, { name: 'Utara', landSizeM2: 100 });
    const [plot] = await getPlots(db, S);
    await addPlanting(db, S, { ...input, plot_id: plot.id });
    await deletePlot(db, plot.id);
    const [p] = await getPlantings(db, S);
    assert.equal(p.plot_id, null);
    await deletePlanting(db, p.id);
    assert.equal((await getPlantings(db, S)).length, 0);
    assert.deepEqual((await getActivities(db, S)).map((a) => a.planting_id), [null]);
  });

  it('tanggal tanam foto: petaknya dulu, abaikan rencana setelah tanggal foto', async () => {
    const db = await openTestDb();
    await addPlanting(db, S, { ...input, plot_id: 1, planting_date: '2026-06-01' });
    await addPlanting(db, S, { ...input, plot_id: 2, planting_date: '2026-06-10' });
    assert.equal(await getPlantingDate(db, S, 2, '2026-06-20'), '2026-06-10');
    assert.equal(await getPlantingDate(db, S, 2, '2026-06-05'), '2026-06-01');
    assert.equal(await getPlantingDate(db, S, null, '2026-06-20'), '2026-06-01');
  });

  it('restore ke HP lain menjaga kaitan jadwal dan jurnal, tanpa ganda', async () => {
    const from = await openTestDb();
    await addPlanting(from, S, input);
    await ensureRowUids(from);
    const data: Record<string, unknown[]> = {};
    for (const t of BACKUP_TABLES) data[t] = await from.getAllAsync(`SELECT * FROM ${t}`);
    const to = await openTestDb();
    await addPlanting(to, S, { ...input, variety: 'IR64', planting_date: '2026-05-01' });
    const payload = { data } as unknown as Parameters<typeof restorePayload>[1];
    await restorePayload(to, payload, async () => null);
    await restorePayload(to, payload, async () => null);
    const plantings = await getPlantings(to, S);
    assert.equal(plantings.length, 2);
    const ciherang = plantings.find((p) => p.variety === 'Ciherang')!;
    const acts = await getActivities(to, S);
    assert.equal(acts.length, 2);
    assert.equal(acts.find((a) => a.title === 'Tanam Ciherang')!.planting_id, ciherang.id);
  });
});
