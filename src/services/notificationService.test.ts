/**
 * Tes penjadwalan notifikasi dari isi database.
 * Run: npm test
 */
import { device, resetDevice } from '../utils/nativeStubs';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { type SQLiteDatabase } from 'expo-sqlite';
import { openTestDb } from '../database/testDb';
import { addDebt, addPayment } from '../database/debtService';
import { addPlanting } from '../database/plantingService';
import { setSetting, SETTING_KEYS } from '../database/settingsService';
import { addDays, toLocalDateString } from '../utils/dateUtil';
import { requestNotificationPermission, sendTestNotification, syncScheduledNotifications } from './notificationService';

const today = toLocalDateString();
let db: SQLiteDatabase;
let season: string;
const ids = () => [...device.scheduled.keys()].sort();
const body = (id: string) => device.scheduled.get(id).content.body as string;

beforeEach(async () => {
  resetDevice();
  db = await openTestDb();
  await db.runAsync('UPDATE seasons SET is_active = 0');
  await db.runAsync(`INSERT INTO seasons (season_code, is_active) VALUES ('LAMA', 0), ('UJI', 1)`);
  season = 'UJI';
  await db.runAsync('DELETE FROM budgets');
  await setSetting(db, SETTING_KEYS.notificationsEnabled, '1');
});

const debt = (due_date: string) =>
  addDebt(db, {
    season_code: season, type: 'loan_in', counterparty: 'Pak Tani', amount: 1_000_000,
    interest_rate: 0, due_date, note: null, date: today,
  });

describe('syncScheduledNotifications', () => {
  it('hutang: memakai sisa tagihan, dan hilang setelah lunas', async () => {
    const id = await debt(addDays(today, 10));
    await addPayment(db, id, 400_000, today);
    await syncScheduledNotifications(db);
    assert.deepEqual(ids(), [`debt_due_${id}`, `debt_lead_${id}`]);
    assert.match(body(`debt_due_${id}`), /Rp 600rb/);
    assert.equal(device.scheduled.get(`debt_due_${id}`).trigger.date.getHours(), 9);

    await addPayment(db, id, 600_000, today);
    await syncScheduledNotifications(db);
    assert.deepEqual(ids(), []);
  });

  it('dijalankan berulang tidak menggandakan pengingat', async () => {
    await debt(addDays(today, 10));
    await syncScheduledNotifications(db);
    await syncScheduledNotifications(db);
    assert.equal(device.scheduled.size, 2);
  });

  it('dimatikan: semua pengingat lama dibatalkan', async () => {
    await debt(addDays(today, 10));
    await syncScheduledNotifications(db);
    await setSetting(db, SETTING_KEYS.notificationsEnabled, '0');
    await syncScheduledNotifications(db);
    assert.equal(device.scheduled.size, 0);
  });

  it('tanpa izin: tidak menjadwalkan apa pun', async () => {
    device.notifPermission = false;
    await debt(addDays(today, 10));
    await syncScheduledNotifications(db);
    assert.equal(device.scheduled.size, 0);
    assert.equal(await requestNotificationPermission(), false);
  });

  it('anggaran: hanya musim aktif dan mulai 80%', async () => {
    const spend = (code: string, category: string, amount: number) =>
      db.runAsync('INSERT INTO expenses (title, amount, category, season_code, date) VALUES (?, ?, ?, ?, ?)',
        ['x', amount, category, code, today]);
    for (const [code, category] of [[season, 'Pupuk'], [season, 'Benih'], ['LAMA', 'Sewa']]) {
      await db.runAsync('INSERT INTO budgets (season_code, category, amount) VALUES (?, ?, 100)', [code, category]);
    }
    await spend('LAMA', 'Sewa', 500);
    await spend(season, 'Pupuk', 79);
    await syncScheduledNotifications(db);
    assert.deepEqual(ids(), []);

    await spend(season, 'Pupuk', 1);
    await syncScheduledNotifications(db);
    assert.deepEqual(ids(), ['budget_daily']);
    assert.match(body('budget_daily'), /Pupuk/);
    assert.doesNotMatch(body('budget_daily'), /Sewa|Benih/);
  });

  it('jadwal tani: harian bila kalender kosong, per jadwal bila terisi', async () => {
    await syncScheduledNotifications(db);
    assert.deepEqual(ids(), []);
    await setSetting(db, SETTING_KEYS.farmReminderEnabled, '1');
    await syncScheduledNotifications(db);
    assert.deepEqual(ids(), ['farm_daily']);

    await addPlanting(db, season, {
      plot_id: null, variety: 'Ciherang', planting_date: today, maturity_days: 120, seedling_age: 21,
    });
    await syncScheduledNotifications(db);
    assert.ok(ids().length > 1);
    for (const [id, n] of device.scheduled) {
      assert.match(id, /^farm_\d{4}-\d{2}-\d{2}$/);
      assert.equal(n.trigger.date.getHours(), 7);
      assert.ok(n.trigger.date.getTime() > Date.now());
      assert.equal(n.trigger.channelId, 'sawahartha');
    }
  });
});

it('notifikasi uji muncul setelah 5 detik', async () => {
  await sendTestNotification();
  assert.equal([...device.scheduled.values()][0].trigger.seconds, 5);
});
