/**
 * AutoBackupRunner - menjalankan backup otomatis saat app dibuka, dilanjutkan, atau ditinggalkan
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useSettings } from '../context/SettingsContext';
import { runAutoBackup, type AutoBackupDeps } from '../utils/autoBackup';
import { buildBackupData, writeAutoBackupFile } from '../utils/jsonBackup';
import { uploadBackupToAppsScript } from '../services/appsScriptService';

export default function AutoBackupRunner() {
  const db = useSQLiteContext();
  const settings = useSettings();
  const latest = useRef(settings);
  latest.current = settings;
  const running = useRef(false);
  const queued = useRef<(() => void) | null>(null);

  const { autoBackupEnabled, autoCloudEnabled, appsScriptUrl, backupFolderVersion } = settings;
  useEffect(() => {
    if (!autoBackupEnabled) return;

    const run = async () => {
      if (!latest.current.autoBackupEnabled) return;
      if (running.current) {
        queued.current = run;
        return;
      }
      running.current = true;
      try {
        const { autoBackupState: state, setAutoBackupState, setLastBackupAt } = latest.current;
        const targets: AutoBackupDeps['targets'] = { folder: writeAutoBackupFile };
        if (autoCloudEnabled && appsScriptUrl) {
          targets.cloud = (json) => uploadBackupToAppsScript(appsScriptUrl, json);
        }
        const next = await runAutoBackup({ now: new Date(), state, build: () => buildBackupData(db), targets });
        if (next === state) return;
        await setAutoBackupState(next);
        if (next.cloud?.at && next.cloud.at !== state.cloud?.at) await setLastBackupAt(next.cloud.at);
      } catch (error) {
        console.error('Error running auto backup:', error);
      } finally {
        running.current = false;
        const next = queued.current;
        queued.current = null;
        // Tunggu render berikutnya supaya memakai status terbaru
        if (next) setTimeout(next, 0);
      }
    };

    run();
    const sub = AppState.addEventListener('change', (status) => {
      if (status === 'active' || status === 'background') run();
    });
    return () => sub.remove();
  }, [db, autoBackupEnabled, autoCloudEnabled, appsScriptUrl, backupFolderVersion]);

  return null;
}
