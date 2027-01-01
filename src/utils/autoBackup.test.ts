/**
 * Unit tests backup otomatis
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  autoBackupFileName, backupWarning, KEEP_DAYS, KEEP_LATEST_DAY, parseAutoBackupState, runAutoBackup, selectExpiredBackups,
  type AutoBackupState,
} from './autoBackup';
import { parseBackupPayload } from './backupCore';

const at = (day: number, hour = 9, minute = 0) => new Date(2027, 0, day, hour, minute);
const payload = (rows: unknown[], settings: unknown[] = []) => ({
  app: 'SawahArtha', formatVersion: 2, exportedAt: String(Math.random()),
  data: { seasons: [{ id: 1 }], expenses: rows, settings },
});

function setup() {
  const files: string[] = [];
  const env = { rows: [{ id: 1 }] as unknown[], settings: [] as unknown[], fail: '', files };
  const run = (state: AutoBackupState, now: Date) =>
    runAutoBackup({
      now,
      state,
      build: async () => payload(env.rows, env.settings),
      targets: {
        folder: async (json, name) => {
          if (env.fail) throw new Error(env.fail);
          assert.ok(parseBackupPayload(json));
          files.push(name);
        },
      },
    });
  return { env, run };
}

describe('runAutoBackup', () => {
  it('menulis sekali, lalu hanya bila data berubah', async () => {
    const { env, run } = setup();
    let s = await run({}, at(1));
    assert.equal(await run(s, at(2)), s);
    env.settings = [{ key: 'theme', value: 'dark' }];
    assert.equal(await run(s, at(2)), s);
    env.rows.push({ id: 2 });
    s = await run(s, at(2));
    assert.deepEqual(env.files, [autoBackupFileName(at(1)), autoBackupFileName(at(2))]);
  });

  it('perubahan dalam 10 menit menunggu, lalu tetap tersimpan', async () => {
    const { env, run } = setup();
    const s = await run({}, at(1, 9, 0));
    env.rows.push({ id: 2 });
    assert.equal(await run(s, at(1, 9, 5)), s);
    await run(s, at(1, 9, 10));
    assert.equal(env.files.length, 2);
  });

  it('jam HP yang mundur tidak menghentikan backup', async () => {
    const { env, run } = setup();
    const s = await run({}, at(20));
    env.rows.push({ id: 2 });
    await run(s, at(1));
    assert.equal(env.files.length, 2);
  });

  it('instalasi kosong tidak dibackup', async () => {
    const { env, run } = setup();
    env.rows = [];
    assert.deepEqual(await run({}, at(1)), {});
    assert.equal(env.files.length, 0);
  });

  it('gagal: waktu berhasil terakhir tetap, lalu dicoba lagi walau data sama', async () => {
    const { env, run } = setup();
    const ok = await run({}, at(1));
    env.rows.push({ id: 2 });
    env.fail = 'Folder hilang';
    let s = await run(ok, at(2));
    s = await run(s, at(3));
    assert.equal(s.folder?.at, ok.folder?.at);
    assert.equal(s.folder?.failingSince, at(2).toISOString());
    assert.equal(backupWarning(s, at(3)), 'folder');
    env.fail = '';
    env.rows.pop();
    s = await run(s, at(4));
    assert.equal(s.folder?.error, undefined);
    assert.equal(backupWarning(s, at(4)), null);
  });

  it('cloud gagal tidak menggagalkan folder, dan baru diperingatkan setelah 3 hari', async () => {
    const s = await runAutoBackup({
      now: at(1), state: {}, build: async () => payload([{ id: 1 }]),
      targets: { cloud: async () => { throw new Error('offline'); }, folder: async () => {} },
    });
    assert.equal(s.folder?.at, at(1).toISOString());
    assert.equal(backupWarning(s, at(3)), null);
    assert.equal(backupWarning(s, at(4)), 'cloud');
  });
});

describe('selectExpiredBackups', () => {
  const uri = (name: string) => `content://tree/primary%3ABackup/document/primary%3ABackup%2F${encodeURIComponent(name)}`;
  it('menyimpan yang terbaru tiap hari untuk 7 hari terakhir', () => {
    const daily = Array.from({ length: 9 }, (_, i) => uri(autoBackupFileName(at(i + 1))));
    const olderSameDay = uri(autoBackupFileName(at(8, 7)));
    const expired = selectExpiredBackups([...daily, olderSameDay]);
    assert.deepEqual(new Set(expired), new Set([daily[0], daily[1], olderSameDay]));
    assert.equal(daily.length + 1 - expired.length, KEEP_DAYS);
  });
  it('hari terakhir menyimpan beberapa berkas, yang terlama dihapus lebih dulu', () => {
    const today = Array.from({ length: KEEP_LATEST_DAY + 2 }, (_, i) => uri(autoBackupFileName(at(9, 6 + i))));
    const yesterday = uri(autoBackupFileName(at(8)));
    assert.deepEqual(new Set(selectExpiredBackups([yesterday, ...today])), new Set(today.slice(0, 2)));
  });
  it('tidak menyentuh berkas lain', () => {
    const others = Array.from({ length: 20 }, (_, i) => uri(`SawahArtha_Backup_2026-01-${String(i + 1).padStart(2, '0')}.json`));
    assert.deepEqual(selectExpiredBackups([...others, uri('foto.jpg'), 'content://%E0%A4%A']), []);
  });
});

it('status rusak dianggap kosong', () => {
  for (const raw of ['{x', '[]', 'null', '', null]) assert.deepEqual(parseAutoBackupState(raw), {});
});
