/**
 * Pengganti modul native (berkas, notifikasi, platform) khusus untuk tes.
 * Impor berkas ini paling atas, sebelum modul yang diuji.
 */
import Module from 'node:module';

type Any = any;

export const device = {
  os: 'android' as 'android' | 'ios',
  /** uri -> isi berkas */
  files: new Map<string, string>(),
  /** Folder yang akan dipilih pengguna; null = dibatalkan */
  pickedFolder: null as string | null,
  folderPrompts: 0,
  /** Lempar galat untuk operasi & uri tertentu */
  fail: null as ((op: string, uri: string) => boolean) | null,
  notifPermission: true,
  /** id -> notifikasi terjadwal */
  scheduled: new Map<string, Any>(),
};

export function resetDevice(): void {
  device.os = 'android';
  device.files.clear();
  device.pickedFolder = null;
  device.folderPrompts = 0;
  device.fail = null;
  device.notifPermission = true;
  device.scheduled.clear();
}

const check = (op: string, uri: string) => {
  if (device.fail?.(op, uri)) throw new Error(`${op} gagal`);
};
const list = (prefix: string) => [...device.files.keys()].filter((uri) => uri.startsWith(prefix));

const fileSystem: Any = {
  documentDirectory: 'file:///app/',
  EncodingType: { Base64: 'base64' },
  getInfoAsync: async (uri: string) => {
    check('info', uri);
    const content = device.files.get(uri);
    return content === undefined ? { exists: false } : { exists: true, size: content.length };
  },
  readAsStringAsync: async (uri: string) => {
    check('read', uri);
    const content = device.files.get(uri);
    if (content === undefined) throw new Error('berkas tidak ada');
    return content;
  },
  writeAsStringAsync: async (uri: string, content: string) => {
    check('write', uri);
    device.files.set(uri, content);
  },
  deleteAsync: async (uri: string) => {
    check('delete', uri);
    device.files.delete(uri);
  },
  makeDirectoryAsync: async () => {},
  readDirectoryAsync: async (dir: string) => list(dir).map((uri) => uri.slice(dir.length)),
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync: async () => {
      device.folderPrompts++;
      return device.pickedFolder ? { granted: true, directoryUri: device.pickedFolder } : { granted: false };
    },
    createFileAsync: async (folder: string, name: string) => {
      check('create', folder);
      const uri = `${folder}/document/primary%3ABackup%2F${encodeURIComponent(`${name}.json`)}`;
      device.files.set(uri, '');
      return uri;
    },
    readDirectoryAsync: async (folder: string) => {
      check('list', folder);
      return list(`${folder}/document/`);
    },
    deleteAsync: async (uri: string) => fileSystem.deleteAsync(uri),
  },
};

const notifications: Any = {
  AndroidImportance: { HIGH: 4 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date', DAILY: 'daily', TIME_INTERVAL: 'timeInterval' },
  setNotificationChannelAsync: async () => {},
  getPermissionsAsync: async () => ({ granted: device.notifPermission }),
  requestPermissionsAsync: async () => ({ granted: device.notifPermission }),
  cancelAllScheduledNotificationsAsync: async () => device.scheduled.clear(),
  scheduleNotificationAsync: async (n: Any) => {
    device.scheduled.set(n.identifier ?? 'tanpa-id', n);
  },
};

const stubs: Record<string, Any> = {
  'react-native': { Platform: { get OS() { return device.os; } } },
  'expo-constants': { __esModule: true, default: { expoGoConfig: null } },
  'expo-file-system/legacy': fileSystem,
  'expo-notifications': notifications,
};

const loader = Module as Any;
const load = loader._load;
loader._load = (request: string, ...rest: Any[]) => stubs[request] ?? load(request, ...rest);
