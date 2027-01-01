/**
 * Tes berkas backup: folder, rotasi, kegagalan, dan bolak-balik backup → restore.
 * Run: npm test
 */
import { device, resetDevice } from './nativeStubs';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openTestDb } from '../database/testDb';
import { autoBackupFileName, fileNameOf, KEEP_DAYS } from './autoBackup';
import { parseBackupPayload } from './backupCore';
import {
  buildBackupData, chooseBackupFolder, getBackupFolder, restoreFromBackup, writeAutoBackupFile, writeBackupFile,
} from './jsonBackup';

const FOLDER = 'content://tree/primary%3ABackup';
const DAY = (d: number) => autoBackupFileName(new Date(2027, 0, d, 9));
const inFolder = () =>
  [...device.files.keys()].filter((uri) => uri.startsWith(FOLDER)).map(fileNameOf).sort();
const putInFolder = (name: string) =>
  device.files.set(`${FOLDER}/document/primary%3ABackup%2F${encodeURIComponent(name)}`, 'lama');

async function pickFolder(): Promise<void> {
  device.pickedFolder = FOLDER;
  await chooseBackupFolder();
  device.folderPrompts = 0;
}

async function seededDb() {
  const db = await openTestDb();
  await db.runAsync(
    `INSERT INTO expenses (title, amount, category, season_code, date) VALUES ('Urea', 250000, 'Pupuk', 'MT-1', '2027-01-01')`
  );
  for (const uri of ['file:///app/receipts/ada.jpg', 'file:///app/receipts/hilang.jpg']) {
    await db.runAsync('INSERT INTO receipt_images (expense_id, image_uri) VALUES (1, ?)', [uri]);
  }
  device.files.set('file:///app/receipts/ada.jpg', 'Rk9UTw==');
  return db;
}

beforeEach(resetDevice);

describe('folder backup', () => {
  it('diingat setelah dipilih, dan batal tidak menghapus pilihan lama', async () => {
    assert.equal(await getBackupFolder(), null);
    assert.equal(await chooseBackupFolder(), null);
    await pickFolder();
    device.pickedFolder = null;
    assert.equal(await chooseBackupFolder(), null);
    assert.equal(await getBackupFolder(), FOLDER);
  });
});

describe('writeAutoBackupFile', () => {
  it('tanpa folder: gagal tanpa memunculkan pemilih folder', async () => {
    await assert.rejects(writeAutoBackupFile('{}', DAY(1)), /belum dipilih/);
    assert.equal(device.folderPrompts, 0);
  });

  it('merapikan berkas otomatis lama saja', async () => {
    await pickFolder();
    const mine = ['SawahArtha_Backup_2026-01-01.json', 'catatan.json'];
    mine.forEach(putInFolder);
    for (let d = 1; d <= KEEP_DAYS + 2; d++) await writeAutoBackupFile(`{"d":${d}}`, DAY(d));
    const expected = Array.from({ length: KEEP_DAYS }, (_, i) => DAY(i + 3));
    assert.deepEqual(inFolder(), [...mine, ...expected].sort());
  });

  it('gagal menulis: berkas kosong dibuang dan backup lama tetap ada', async () => {
    await pickFolder();
    for (let d = 1; d <= KEEP_DAYS; d++) putInFolder(DAY(d));
    const before = inFolder();
    device.fail = (op, uri) => op === 'write' && uri.startsWith(FOLDER);
    await assert.rejects(writeAutoBackupFile('{}', DAY(20)), /write gagal/);
    assert.deepEqual(inFolder(), before);
  });

  it('gagal merapikan tidak dianggap gagal backup', async () => {
    await pickFolder();
    for (let d = 1; d <= KEEP_DAYS; d++) putInFolder(DAY(d));
    for (const broken of ['delete', 'list']) {
      device.fail = (op) => op === broken;
      await writeAutoBackupFile('{}', DAY(broken === 'delete' ? 20 : 21));
    }
    assert.ok(inFolder().includes(DAY(20)) && inFolder().includes(DAY(21)));
  });

  it('iOS: disimpan di penyimpanan app dengan rotasi yang sama', async () => {
    device.os = 'ios';
    for (let d = 1; d <= KEEP_DAYS + 1; d++) await writeAutoBackupFile('{}', DAY(d));
    const names = [...device.files.keys()].map(fileNameOf).sort();
    assert.deepEqual(names, Array.from({ length: KEEP_DAYS }, (_, i) => DAY(i + 2)));
  });
});

describe('backup manual', () => {
  it('meminta folder sekali saja, dan menolak bila dibatalkan', async () => {
    const db = await seededDb();
    await assert.rejects(writeBackupFile(db), /Izin akses folder ditolak/);
    device.pickedFolder = FOLDER;
    await writeBackupFile(db);
    await writeBackupFile(db);
    assert.equal(device.folderPrompts, 2); // satu yang dibatalkan, satu yang dipilih
  });

  it('backup → restore di HP baru: catatan dan foto kembali', async () => {
    await pickFolder();
    const { filePath, skippedPhotos } = await writeBackupFile(await seededDb());
    assert.equal(skippedPhotos, 1);
    const payload = parseBackupPayload(device.files.get(filePath)!);

    resetDevice();
    const fresh = await openTestDb();
    await restoreFromBackup(fresh, payload);
    const rows = await fresh.getAllAsync<{ title: string; amount: number }>('SELECT title, amount FROM expenses');
    assert.deepEqual(rows, [{ title: 'Urea', amount: 250000 }]);
    assert.equal(device.files.get('file:///app/receipts/ada.jpg'), 'Rk9UTw==');

    await restoreFromBackup(fresh, payload);
    assert.equal((await fresh.getAllAsync('SELECT id FROM expenses')).length, 1);
  });

  it('backup otomatis bisa dipulihkan walau tanpa isi foto', async () => {
    await pickFolder();
    await writeAutoBackupFile(JSON.stringify(await buildBackupData(await seededDb())), DAY(1));
    const uri = [...device.files.keys()].find((u) => fileNameOf(u) === DAY(1))!;
    const payload = parseBackupPayload(device.files.get(uri)!);
    resetDevice();
    const fresh = await openTestDb();
    await restoreFromBackup(fresh, payload);
    assert.equal((await fresh.getAllAsync('SELECT id FROM expenses')).length, 1);
  });

  it('restore gagal: data dan foto tidak tertinggal setengah', async () => {
    await pickFolder();
    const { filePath } = await writeBackupFile(await seededDb());
    const payload = parseBackupPayload(device.files.get(filePath)!);
    resetDevice();
    const fresh = await openTestDb();
    const broken = Object.assign(Object.create(fresh), {
      withTransactionAsync: (fn: () => Promise<void>) =>
        fresh.withTransactionAsync(async () => {
          await fn();
          assert.ok(device.files.has('file:///app/receipts/ada.jpg'));
          throw new Error('disk penuh');
        }),
    });
    await assert.rejects(restoreFromBackup(broken, payload), /disk penuh/);
    assert.equal(device.files.size, 0);
    assert.equal((await fresh.getAllAsync('SELECT id FROM expenses')).length, 0);
  });
});
