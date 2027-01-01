/**
 * Backup otomatis (murni — unit-testable; penulisan berkas & unggah disuntikkan).
 *
 * Dijalankan saat app dibuka, dilanjutkan, atau ditinggalkan. Data hanya berubah lewat app,
 * jadi tidak perlu tugas latar belakang. Isi foto tidak ikut supaya tetap ringan.
 */
import { toLocalDateString } from './dateUtil';
import type { BackupPayload } from './backupCore';

export type BackupTarget = 'folder' | 'cloud';

export interface TargetState {
  /** Backup terakhir yang berhasil (ISO) */
  at?: string;
  /** Sidik data pada backup terakhir yang berhasil */
  hash?: string;
  error?: string;
  /** Kegagalan pertama sejak terakhir berhasil (ISO) */
  failingSince?: string;
}

export type AutoBackupState = Partial<Record<BackupTarget, TargetState>>;

/** Jumlah hari terakhir yang berkasnya disimpan */
export const KEEP_DAYS = 7;
/** Jumlah berkas yang disimpan untuk hari terakhir */
export const KEEP_LATEST_DAY = 10;
const MIN_INTERVAL_MS = 10 * 60 * 1000;
const CLOUD_WARN_MS = 3 * 24 * 60 * 60 * 1000;
const FILE_PATTERN = /^SawahArtha_Otomatis_(\d{4}-\d{2}-\d{2})_(\d{6})( \(\d+\))?\.json$/;

export function parseAutoBackupState(raw: string | null | undefined): AutoBackupState {
  try {
    const value = JSON.parse(raw || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function autoBackupFileName(now: Date): string {
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join('');
  return `SawahArtha_Otomatis_${toLocalDateString(now)}_${time}.json`;
}

/** Nama berkas dari URI biasa maupun URI folder Android (ter-encode). */
export function fileNameOf(uri: string): string {
  try {
    return decodeURIComponent(uri).split('/').pop() ?? '';
  } catch {
    return '';
  }
}

/**
 * Berkas otomatis yang boleh dihapus: simpan yang terbaru tiap hari, untuk KEEP_DAYS hari
 * terakhir. Hari terakhir menyimpan beberapa berkas, supaya catatan yang baru saja terhapus
 * masih bisa dipulihkan walau backup berikutnya sudah berjalan. Berkas lain di folder itu, termasuk backup manual, tidak pernah dipilih.
 */
export function selectExpiredBackups(uris: string[]): string[] {
  const files = uris
    .map((uri) => ({ uri, name: fileNameOf(uri) }))
    .filter((f) => FILE_PATTERN.test(f.name))
    .sort((a, b) => b.name.localeCompare(a.name));
  const perDay = new Map<string, number>();
  return files
    .filter(({ name }) => {
      const day = FILE_PATTERN.exec(name)![1];
      const kept = perDay.get(day) ?? 0;
      if (kept === 0 && perDay.size >= KEEP_DAYS) return true;
      const limit = perDay.size === 0 || (perDay.size === 1 && kept > 0) ? KEEP_LATEST_DAY : 1;
      if (kept >= limit) return true;
      perDay.set(day, kept + 1);
      return false;
    })
    .map((f) => f.uri);
}

/** FNV-1a 32-bit ditambah panjang; cukup untuk mendeteksi perubahan data. */
export function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return `${text.length}-${(hash >>> 0).toString(16)}`;
}

/** Instalasi kosong tidak dibackup, supaya tidak menimpa backup cloud yang berisi. */
function hasRecords(data: BackupPayload['data']): boolean {
  const defaults = ['seasons', 'budgets', 'budget_logs', 'settings'];
  return Object.entries(data).some(([table, rows]) => !defaults.includes(table) && rows.length > 0);
}

export interface AutoBackupDeps {
  now: Date;
  state: AutoBackupState;
  build: () => Promise<BackupPayload>;
  targets: Partial<Record<BackupTarget, (json: string, fileName: string) => Promise<void>>>;
}

/** Mengembalikan status baru, atau status yang sama bila tidak ada yang perlu dilakukan. */
export async function runAutoBackup({ now, state, build, targets }: AutoBackupDeps): Promise<AutoBackupState> {
  const waiting = (key: BackupTarget) => {
    const at = state[key]?.at;
    const elapsed = at ? now.getTime() - new Date(at).getTime() : Infinity;
    return elapsed >= 0 && elapsed < MIN_INTERVAL_MS;
  };
  const due = (Object.keys(targets) as BackupTarget[]).filter((key) => !waiting(key));
  if (due.length === 0) return state;

  const payload = await build();
  if (!hasRecords(payload.data)) return state;
  // Pengaturan ikut dibackup, tetapi perubahannya saja tidak memicu backup baru.
  const { settings: _settings, ...records } = payload.data;
  const hash = fingerprint(JSON.stringify(records));
  const json = JSON.stringify(payload);

  let next = state;
  for (const key of due) {
    const previous = state[key];
    if (previous?.hash === hash && !previous.error) continue;
    try {
      await targets[key]!(json, autoBackupFileName(now));
      next = { ...next, [key]: { at: now.toISOString(), hash } };
    } catch (error) {
      next = {
        ...next,
        [key]: {
          ...previous,
          error: error instanceof Error ? error.message : String(error),
          failingSince: previous?.failingSince ?? now.toISOString(),
        },
      };
    }
  }
  return next;
}

/** Gagal yang perlu diberitahukan. Cloud diberi waktu karena sinyal di sawah sering hilang. */
export function backupWarning(state: AutoBackupState, now: Date): BackupTarget | null {
  if (state.folder?.error) return 'folder';
  const since = state.cloud?.error ? state.cloud.failingSince : undefined;
  return since && now.getTime() - new Date(since).getTime() >= CLOUD_WARN_MS ? 'cloud' : null;
}
