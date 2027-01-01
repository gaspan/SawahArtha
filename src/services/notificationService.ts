/**
 * NotificationService (Tier 5)
 * Local scheduled notifications via expo-notifications:
 *  - Reminder jatuh tempo hutang (H-3 & H-0, lalu harian jika overdue)
 *  - Peringatan anggaran terlampaui (harian saat ada kategori >= 80%)
 *  - Cek ulang keluhan tanaman yang belum selesai
 *  - Pengingat jadwal tani (opsional): per jadwal kalender tanam, atau harian bila kalender kosong
 *
 * Expo Go (SDK 53+) removed expo-notifications — importing/requiring it at
 * runtime crashes the JS environment. We detect Expo Go via Constants and
 * skip ALL expo-notifications access in that environment.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { type SQLiteDatabase } from 'expo-sqlite';
import { getDebtBalance, type Debt } from '../database/debtService';
import type { Planting } from '../database/plantingService';
import { buildSchedule, type RecordedTask } from '../utils/plantingSchedule';
import { findProblem } from '../utils/paddyProblems';
import { toLocalDateString } from '../utils/dateUtil';
import { getSetting, SETTING_KEYS } from '../database/settingsService';
import {
  computeDebtNotifications,
  computeBudgetWarningBody,
  computeComplaintNotifications,
  computeFarmNotifications,
  REMINDER_HOUR,
  FARM_HOUR,
  type PlannedNotification,
} from '../utils/notificationCore';

const IS_EXPO_GO = Constants.expoGoConfig != null;

const CHANNEL_ID = 'sawahartha';
const DAILY_BUDGET_ID = 'budget_daily';
const DAILY_FARM_ID = 'farm_daily';

type NotifApi = typeof import('expo-notifications');

let _checked = false;
let _apiCache: NotifApi | null = null;

function getNotificationsApi(): NotifApi | null {
  if (IS_EXPO_GO) return null;
  if (_checked) return _apiCache;
  _checked = true;
  try {
    _apiCache = require('expo-notifications');
  } catch {
    _apiCache = null;
  }
  return _apiCache;
}

export function isNotificationsAvailable(): boolean {
  return getNotificationsApi() !== null;
}

function ensureApi(): NonNullable<ReturnType<typeof getNotificationsApi>> {
  const api = getNotificationsApi();
  if (!api) throw new Error('expo-notifications tidak tersedia');
  return api;
}

export async function ensureNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const N = getNotificationsApi();
  if (!N) return;
  await N.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Pengingat SawahArtha',
    importance: N.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#059669',
  });
}

export async function hasNotificationPermission(): Promise<boolean> {
  const N = getNotificationsApi();
  if (!N) return false;
  const s = await N.getPermissionsAsync();
  return s.granted || s.ios?.status === N.IosAuthorizationStatus.PROVISIONAL;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!getNotificationsApi()) return false;
  if (await hasNotificationPermission()) return true;
  const N = ensureApi();
  const res = await N.requestPermissionsAsync();
  return res.granted || res.ios?.status === N.IosAuthorizationStatus.PROVISIONAL;
}

export async function notificationsEnabled(db: SQLiteDatabase): Promise<boolean> {
  const raw = await getSetting(db, SETTING_KEYS.notificationsEnabled);
  return raw === '1';
}

export async function farmReminderEnabled(db: SQLiteDatabase): Promise<boolean> {
  const raw = await getSetting(db, SETTING_KEYS.farmReminderEnabled);
  return raw === '1';
}

async function schedulePlanned(planned: PlannedNotification[]): Promise<void> {
  const N = ensureApi();
  const now = Date.now();
  for (const p of planned) {
    if (p.triggerAt.getTime() <= now) continue;
    await N.scheduleNotificationAsync({
      identifier: p.id,
      content: { title: p.title, body: p.body, sound: false },
      trigger: {
        type: N.SchedulableTriggerInputTypes.DATE,
        date: p.triggerAt,
        channelId: CHANNEL_ID,
      },
    });
  }
}

async function scheduleDaily(
  id: string,
  title: string,
  body: string,
  hour: number
): Promise<void> {
  const N = ensureApi();
  await N.scheduleNotificationAsync({
    identifier: id,
    content: { title, body, sound: false },
    trigger: {
      type: N.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute: 0,
      channelId: CHANNEL_ID,
    },
  });
}

export async function syncScheduledNotifications(
  db: SQLiteDatabase
): Promise<void> {
  const N = getNotificationsApi();
  if (!N) return;
  await ensureNotificationChannel();
  if (!(await hasNotificationPermission())) return;
  const on = await notificationsEnabled(db);
  await N.cancelAllScheduledNotificationsAsync();
  if (!on) return;

  const openDebts = await db.getAllAsync<Debt>(
    'SELECT * FROM debts WHERE is_settled = 0 AND due_date IS NOT NULL'
  );
  const debts = openDebts.map((d) => ({ ...d, amount: getDebtBalance(d).remaining }));

  const budgets = await db.getAllAsync<{ category: string; percentUsed: number }>(`
    SELECT b.category AS category,
           COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.season_code = b.season_code AND e.category = b.category), 0)
           / NULLIF(b.amount, 0) * 100 AS percentUsed
    FROM budgets b
    JOIN seasons s ON s.season_code = b.season_code AND s.is_active = 1
  `);

  const budgetBody = computeBudgetWarningBody(budgets);
  if (budgetBody) {
    await scheduleDaily(
      DAILY_BUDGET_ID,
      'Anggaran melebihi batas 📊',
      budgetBody,
      REMINDER_HOUR
    );
  }

  if (await farmReminderEnabled(db)) {
    const plantings = await db.getAllAsync<Planting & { plot_name: string | null }>(`
      SELECT pl.*, p.name AS plot_name FROM plantings pl
      JOIN seasons s ON s.season_code = pl.season_code AND s.is_active = 1
      LEFT JOIN plots p ON p.id = pl.plot_id
    `);
    if (plantings.length > 0) {
      const records = await db.getAllAsync<RecordedTask>(
        'SELECT planting_id, task_key, date FROM farming_activities WHERE planting_id IS NOT NULL'
      );
      const today = toLocalDateString();
      const tasks = plantings.flatMap((p) =>
        buildSchedule(p, records, today).map((t) => ({
          ...t,
          label: p.plot_name ? `${p.variety} · ${p.plot_name}` : p.variety,
        }))
      );
      await schedulePlanned(computeFarmNotifications(tasks, new Date()));
    } else {
      await scheduleDaily(
        DAILY_FARM_ID,
        'Pengingat jadwal tani 🌾',
        'Jangan lupa cek jadwal kegiatan tani Anda hari ini.',
        FARM_HOUR
      );
    }
  }

  await schedulePlanned(computeDebtNotifications(debts, new Date()));

  const complaints = await db.getAllAsync<{
    id: number;
    problem_key: string | null;
    plot_name: string | null;
    recheck_date: string;
  }>(`
    SELECT c.id, c.problem_key, c.recheck_date, p.name AS plot_name FROM complaints c
    JOIN seasons s ON s.season_code = c.season_code AND s.is_active = 1
    LEFT JOIN plots p ON p.id = c.plot_id
    WHERE c.status <> 'selesai' AND c.recheck_date IS NOT NULL
  `);
  await schedulePlanned(
    computeComplaintNotifications(
      complaints.map((c) => ({ ...c, problem: findProblem(c.problem_key)?.name ?? null })),
      new Date()
    )
  );
}

export async function sendTestNotification(): Promise<void> {
  const N = ensureApi();
  await ensureNotificationChannel();
  await N.scheduleNotificationAsync({
    content: {
      title: 'Notifikasi SawahArtha 🔔',
      body: 'Pengingat berfungsi! Jatuh tempo hutang & anggaran akan dikirim otomatis.',
      sound: false,
    },
    trigger: {
      type: N.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 5,
      channelId: CHANNEL_ID,
    },
  });
}
