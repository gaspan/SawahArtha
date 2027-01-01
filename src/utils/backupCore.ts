/**
 * Pure JSON backup helpers (no expo/react-native imports — unit-testable)
 */
import { toLocalDateString } from './dateUtil';

export interface BackupPayload {
  app: string;
  formatVersion: number;
  exportedAt: string;
  data: Record<string, unknown[]>;
  /** Isi foto (base64) per nama berkas — hanya ada di backup berkas lokal. */
  files?: Record<string, string>;
}

export function backupFileName(date = new Date()): string {
  return `SawahArtha_Backup_${toLocalDateString(date)}.json`;
}

export function parseBackupPayload(raw: string): BackupPayload {
  const payload = JSON.parse(raw) as BackupPayload;
  if (!payload || payload.app !== 'SawahArtha' || !payload.data) {
    throw new Error('Format file backup tidak valid.');
  }
  return payload;
}
