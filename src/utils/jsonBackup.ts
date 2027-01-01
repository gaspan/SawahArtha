/**
 * Full JSON backup/restore (Tier 4D)
 * Unlike CSV, this preserves ALL data tables + settings (lihat BACKUP_TABLES di
 * restoreCore). Backup berkas lokal juga memuat isi foto jurnal & nota.
 */
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { type SQLiteDatabase } from 'expo-sqlite';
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

export async function writeBackupFile(
  db: SQLiteDatabase
): Promise<{ filePath: string; skippedPhotos: number }> {
  const payload = await buildBackupData(db);
  const { files, skipped: skippedPhotos } = await readPhotoFiles(payload);
  const json = JSON.stringify({ ...payload, files });

  if (Platform.OS === 'android') {
    const { StorageAccessFramework } = FileSystem;
    const uriFile = `${FileSystem.documentDirectory}backup_dir_uri.txt`;

    let directoryUri = '';
    try {
      const exists = await FileSystem.getInfoAsync(uriFile);
      if (exists.exists) {
        directoryUri = await FileSystem.readAsStringAsync(uriFile);
      }
    } catch {
      // ignore
    }

    if (!directoryUri) {
      const permissions = await StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!permissions.granted) {
        throw new Error('Izin akses folder ditolak. Gagal menyimpan file backup.');
      }
      directoryUri = permissions.directoryUri;
      await FileSystem.writeAsStringAsync(uriFile, directoryUri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
    }

    const cleanName = backupFileName().replace('.json', '');
    const fileUri = await StorageAccessFramework.createFileAsync(
      directoryUri,
      cleanName,
      'application/json'
    );
    await FileSystem.writeAsStringAsync(fileUri, json, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    return { filePath: fileUri, skippedPhotos };
  }

  const filePath = `${FileSystem.documentDirectory}${backupFileName()}`;
  await FileSystem.writeAsStringAsync(filePath, json, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  return { filePath, skippedPhotos };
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
