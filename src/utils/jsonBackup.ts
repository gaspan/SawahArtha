/**
 * Full JSON backup/restore (Tier 4D)
 * Unlike CSV, this preserves ALL data tables + settings (lihat BACKUP_TABLES di
 * restoreCore). Backup berkas lokal juga memuat isi foto jurnal & nota.
 */
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { type SQLiteDatabase } from 'expo-sqlite';
import { selectExpiredBackups } from './autoBackup';
import { backupFileName, type BackupPayload } from './backupCore';
import {
  BACKUP_TABLES,
  PHOTO_TABLES,
  ensureRowUids,
  photoBaseName,
  restorePayload,
  type RestoreResult,
} from './restoreCore';

/** Batas total isi foto per berkas backup, supaya memori HP tidak habis. */
const MAX_PHOTO_BYTES = 25 * 1024 * 1024;

const PHOTO_DIRS: Record<string, string> = {
  diary_photos: 'diary_photos/',
  receipt_images: 'receipts/',
  complaint_photos: 'complaint_photos/',
};

export async function buildBackupData(
  db: SQLiteDatabase
): Promise<BackupPayload> {
  await ensureRowUids(db);
  const data: Record<string, unknown[]> = {};
  for (const table of [...BACKUP_TABLES, 'settings']) {
    data[table] = await db.getAllAsync(`SELECT * FROM ${table}`);
  }
  return {
    app: 'SawahArtha',
    formatVersion: 2,
    exportedAt: new Date().toISOString(),
    data,
  };
}

/** Baca isi foto (terbaru dulu) sampai batas ukuran. */
async function readPhotoFiles(
  payload: BackupPayload
): Promise<{ files: Record<string, string>; skipped: number }> {
  const files: Record<string, string> = {};
  let bytes = 0;
  let skipped = 0;
  for (const table of PHOTO_TABLES) {
    const rows = [...payload.data[table]].reverse() as { image_uri: string }[];
    for (const { image_uri } of rows) {
      const name = photoBaseName(image_uri);
      try {
        const info = await FileSystem.getInfoAsync(image_uri);
        if (!name || !info.exists || bytes + info.size > MAX_PHOTO_BYTES) {
          skipped++;
          continue;
        }
        files[name] = await FileSystem.readAsStringAsync(image_uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        bytes += info.size;
      } catch {
        skipped++;
      }
    }
  }
  return { files, skipped };
}

/** Pindahkan foto nota dari cache (bisa dihapus sistem) ke penyimpanan permanen. */
export async function persistReceiptImage(uri: string): Promise<string> {
  const dir = `${FileSystem.documentDirectory}${PHOTO_DIRS.receipt_images}`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const dest = `${dir}receipt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
  await FileSystem.copyAsync({ from: uri, to: dest });
  return dest;
}

const folderUriFile = () => `${FileSystem.documentDirectory}backup_dir_uri.txt`;

/** Folder backup yang sudah dipilih (Android), atau null. */
export async function getBackupFolder(): Promise<string | null> {
  try {
    if (!(await FileSystem.getInfoAsync(folderUriFile())).exists) return null;
    return (await FileSystem.readAsStringAsync(folderUriFile())) || null;
  } catch {
    return null;
  }
}

/** Minta pengguna memilih folder backup (Android); null bila dibatalkan. */
export async function chooseBackupFolder(): Promise<string | null> {
  const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permissions.granted) return null;
  await FileSystem.writeAsStringAsync(folderUriFile(), permissions.directoryUri);
  return permissions.directoryUri;
}

/** Tulis berkas baru di folder Android; berkas yang gagal ditulis tidak ditinggalkan. */
async function writeToFolder(folder: string, fileName: string, json: string): Promise<string> {
  const { StorageAccessFramework } = FileSystem;
  const uri = await StorageAccessFramework.createFileAsync(
    folder,
    fileName.replace('.json', ''),
    'application/json'
  );
  try {
    await FileSystem.writeAsStringAsync(uri, json);
  } catch (error) {
    await StorageAccessFramework.deleteAsync(uri, { idempotent: true }).catch(() => {});
    throw error;
  }
  return uri;
}

export async function writeBackupFile(
  db: SQLiteDatabase
): Promise<{ filePath: string; skippedPhotos: number }> {
  const payload = await buildBackupData(db);
  const { files, skipped: skippedPhotos } = await readPhotoFiles(payload);
  const json = JSON.stringify({ ...payload, files });

  if (Platform.OS === 'android') {
    const folder = (await getBackupFolder()) ?? (await chooseBackupFolder());
    if (!folder) throw new Error('Izin akses folder ditolak. Gagal menyimpan file backup.');
    return { filePath: await writeToFolder(folder, backupFileName(), json), skippedPhotos };
  }

  const filePath = `${FileSystem.documentDirectory}${backupFileName()}`;
  await FileSystem.writeAsStringAsync(filePath, json);
  return { filePath, skippedPhotos };
}

/** Simpan backup otomatis, lalu hapus berkas otomatis yang sudah lama. */
export async function writeAutoBackupFile(json: string, fileName: string): Promise<void> {
  let existing: string[];
  if (Platform.OS === 'android') {
    const folder = await getBackupFolder();
    if (!folder) throw new Error('Folder backup belum dipilih.');
    await writeToFolder(folder, fileName, json);
    existing = await FileSystem.StorageAccessFramework.readDirectoryAsync(folder).catch(() => []);
  } else {
    const folder = `${FileSystem.documentDirectory}backup_otomatis/`;
    await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
    await FileSystem.writeAsStringAsync(folder + fileName, json);
    existing = (await FileSystem.readDirectoryAsync(folder)).map((name) => folder + name);
  }
  // Backup baru sudah aman; gagal merapikan berkas lama bukan kegagalan backup.
  for (const uri of selectExpiredBackups(existing)) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
}

/** Gabungkan backup ke database; lihat restorePayload untuk aturannya. */
export async function restoreFromBackup(
  db: SQLiteDatabase,
  payload: BackupPayload
): Promise<RestoreResult> {
  const written: string[] = [];

  const resolvePhoto = async (imageUri: string, table: string): Promise<string | null> => {
    const name = photoBaseName(imageUri);
    if (!name) return null;
    const dir = `${FileSystem.documentDirectory}${PHOTO_DIRS[table]}`;
    const dest = `${dir}${name}`;
    if ((await FileSystem.getInfoAsync(dest)).exists) return dest;
    const content = payload.files?.[name];
    if (typeof content !== 'string') return null;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    await FileSystem.writeAsStringAsync(dest, content, {
      encoding: FileSystem.EncodingType.Base64,
    });
    written.push(dest);
    return dest;
  };

  try {
    return await restorePayload(db, payload, resolvePhoto);
  } catch (error) {
    // Transaksi dibatalkan: jangan tinggalkan foto tanpa catatan
    for (const uri of written) {
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
    throw error;
  }
}
