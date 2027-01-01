/**
 * SettingsContext - Preferences store (Tier 4C/4D)
 * number format, default land size / ref price for new seasons, last backup time.
 */
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  type ReactNode,
} from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { getAllSettings, getSetting, setSetting, SETTING_KEYS } from '../database/settingsService';
import { parseAutoBackupState, type AutoBackupState } from '../utils/autoBackup';
import { setThousandsSeparator } from '../utils/formatConfig';
import { setRendemenRatio, DEFAULT_RENDEMEN_RATIO } from '../utils/zakat';

export type NumberFormat = 'dot' | 'comma';

interface SettingsContextType {
  numberFormat: NumberFormat;
  setNumberFormat: (format: NumberFormat) => Promise<void>;
  defaultLandSize: number;
  setDefaultLandSize: (size: number) => Promise<void>;
  defaultRefPrice: number;
  setDefaultRefPrice: (price: number) => Promise<void>;
  lastBackupAt: string | null;
  setLastBackupAt: (iso: string | null) => Promise<void>;
  notificationsEnabled: boolean;
  setNotificationsEnabled: (enabled: boolean) => Promise<void>;
  farmReminderEnabled: boolean;
  setFarmReminderEnabled: (enabled: boolean) => Promise<void>;
  rendemenRatio: number;
  setRendemenRatioSetting: (ratio: number) => Promise<void>;
  appsScriptUrl: string;
  setAppsScriptUrl: (url: string) => Promise<void>;
  autoBackupEnabled: boolean;
  setAutoBackupEnabled: (enabled: boolean) => Promise<void>;
  autoCloudEnabled: boolean;
  setAutoCloudEnabled: (enabled: boolean) => Promise<void>;
  autoBackupState: AutoBackupState;
  setAutoBackupState: (state: AutoBackupState) => Promise<void>;
  /** Bertambah saat folder backup diganti, supaya backup langsung dicoba lagi. */
  backupFolderVersion: number;
  /** Panggil setelah folder diganti: backup ditulis ulang ke folder baru. */
  onBackupFolderChanged: () => Promise<void>;
  /** Muat ulang dari database, mis. setelah restore backup. */
  reloadSettings: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [numberFormat, setNumberFormatState] = useState<NumberFormat>('dot');
  const [defaultLandSize, setDefaultLandSizeState] = useState(1400);
  const [defaultRefPrice, setDefaultRefPriceState] = useState(0);
  const [lastBackupAt, setLastBackupAtState] = useState<string | null>(null);
  const [notificationsEnabled, setNotificationsEnabledState] = useState(false);
  const [farmReminderEnabled, setFarmReminderEnabledState] = useState(false);
  const [rendemenRatio, setRendemenRatioState] = useState(DEFAULT_RENDEMEN_RATIO);
  const [appsScriptUrl, setAppsScriptUrlState] = useState('');
  const [autoBackupEnabled, setAutoBackupEnabledState] = useState(false);
  const [autoCloudEnabled, setAutoCloudEnabledState] = useState(false);
  const [autoBackupState, setAutoBackupStateState] = useState<AutoBackupState>({});
  const [backupFolderVersion, setBackupFolderVersion] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);

  const applySettings = useCallback((settings: Record<string, string>) => {
    const nf = settings[SETTING_KEYS.numberFormat];
    const dls = settings[SETTING_KEYS.defaultLandSize];
    const drp = settings[SETTING_KEYS.defaultRefPrice];
    const lba = settings[SETTING_KEYS.lastBackupAt];
    const ntf = settings[SETTING_KEYS.notificationsEnabled];
    const farm = settings[SETTING_KEYS.farmReminderEnabled];
    const rendemen = settings[SETTING_KEYS.rendemenRatio];
    const asUrl = settings[SETTING_KEYS.appsScriptUrl];

    const fmt: NumberFormat = nf === 'comma' ? 'comma' : 'dot';
    setNumberFormatState(fmt);
    setThousandsSeparator(fmt === 'comma' ? ',' : '.');
    if (dls) setDefaultLandSizeState(parseFloat(dls) || 1400);
    if (drp) setDefaultRefPriceState(parseFloat(drp) || 0);
    if (lba) setLastBackupAtState(lba);
    setNotificationsEnabledState(ntf === '1');
    setFarmReminderEnabledState(farm === '1');
    if (asUrl) setAppsScriptUrlState(asUrl);
    setAutoBackupEnabledState(settings[SETTING_KEYS.autoBackupEnabled] === '1');
    setAutoCloudEnabledState(settings[SETTING_KEYS.autoCloudEnabled] === '1');
    setAutoBackupStateState(parseAutoBackupState(settings[SETTING_KEYS.autoBackupState]));
    const ratio = parseFloat(rendemen || '');
    if (!isNaN(ratio) && ratio > 0) {
      setRendemenRatioState(ratio);
      setRendemenRatio(ratio);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        const settings = await getAllSettings(db);
        if (!isMounted) return;

        applySettings(settings);
      } catch (error: any) {
        if (!isMounted) return;
        if (
          error?.message?.includes('already released') ||
          error?.message?.includes('closed')
        ) {
          return;
        }
        console.error('Error loading settings:', error);
      } finally {
        if (isMounted) {
          setIsLoaded(true);
        }
      }
    };
    load();
    return () => {
      isMounted = false;
    };
  }, [db, applySettings]);

  const reloadSettings = useCallback(async () => {
    applySettings(await getAllSettings(db));
  }, [db, applySettings]);

  const setNumberFormat = useCallback(
    async (format: NumberFormat) => {
      setNumberFormatState(format);
      setThousandsSeparator(format === 'comma' ? ',' : '.');
      try {
        await setSetting(db, SETTING_KEYS.numberFormat, format);
      } catch (error) {
        console.error('Error saving number format:', error);
      }
    },
    [db]
  );

  const setDefaultLandSize = useCallback(
    async (size: number) => {
      setDefaultLandSizeState(size);
      try {
        await setSetting(db, SETTING_KEYS.defaultLandSize, String(size));
      } catch (error) {
        console.error('Error saving default land size:', error);
      }
    },
    [db]
  );

  const setDefaultRefPrice = useCallback(
    async (price: number) => {
      setDefaultRefPriceState(price);
      try {
        await setSetting(db, SETTING_KEYS.defaultRefPrice, String(price));
      } catch (error) {
        console.error('Error saving default ref price:', error);
      }
    },
    [db]
  );

  const setLastBackupAt = useCallback(
    async (iso: string | null) => {
      setLastBackupAtState(iso);
      try {
        await setSetting(db, SETTING_KEYS.lastBackupAt, iso ?? '');
      } catch (error) {
        console.error('Error saving last backup time:', error);
      }
    },
    [db]
  );

  const setNotificationsEnabled = useCallback(
    async (enabled: boolean) => {
      setNotificationsEnabledState(enabled);
      try {
        await setSetting(db, SETTING_KEYS.notificationsEnabled, enabled ? '1' : '0');
      } catch (error) {
        console.error('Error saving notifications setting:', error);
      }
    },
    [db]
  );

  const setFarmReminderEnabled = useCallback(
    async (enabled: boolean) => {
      setFarmReminderEnabledState(enabled);
      try {
        await setSetting(db, SETTING_KEYS.farmReminderEnabled, enabled ? '1' : '0');
      } catch (error) {
        console.error('Error saving farm reminder setting:', error);
      }
    },
    [db]
  );

  const setRendemenRatioSetting = useCallback(
    async (ratio: number) => {
      setRendemenRatioState(ratio);
      setRendemenRatio(ratio);
      try {
        await setSetting(db, SETTING_KEYS.rendemenRatio, String(ratio));
      } catch (error) {
        console.error('Error saving rendemen setting:', error);
      }
    },
    [db]
  );

  const setAppsScriptUrl = useCallback(
    async (url: string) => {
      setAppsScriptUrlState(url);
      try {
        await setSetting(db, SETTING_KEYS.appsScriptUrl, url);
      } catch (error) {
        console.error('Error saving apps script url:', error);
      }
    },
    [db]
  );

  const setAutoBackupEnabled = useCallback(
    async (enabled: boolean) => {
      setAutoBackupEnabledState(enabled);
      await setSetting(db, SETTING_KEYS.autoBackupEnabled, enabled ? '1' : '0');
    },
    [db]
  );

  const setAutoCloudEnabled = useCallback(
    async (enabled: boolean) => {
      setAutoCloudEnabledState(enabled);
      await setSetting(db, SETTING_KEYS.autoCloudEnabled, enabled ? '1' : '0');
    },
    [db]
  );

  const setAutoBackupState = useCallback(
    async (state: AutoBackupState) => {
      setAutoBackupStateState(state);
      await setSetting(db, SETTING_KEYS.autoBackupState, JSON.stringify(state));
    },
    [db]
  );

  const onBackupFolderChanged = useCallback(async () => {
    await setAutoBackupState({ ...autoBackupState, folder: undefined });
    setBackupFolderVersion((v) => v + 1);
  }, [autoBackupState, setAutoBackupState]);

  const value = useMemo<SettingsContextType>(
    () => ({
      numberFormat,
      setNumberFormat,
      defaultLandSize,
      setDefaultLandSize,
      defaultRefPrice,
      setDefaultRefPrice,
      lastBackupAt,
      setLastBackupAt,
      notificationsEnabled,
      setNotificationsEnabled,
      farmReminderEnabled,
      setFarmReminderEnabled,
      rendemenRatio,
      setRendemenRatioSetting,
      appsScriptUrl,
      setAppsScriptUrl,
      autoBackupEnabled,
      setAutoBackupEnabled,
      autoCloudEnabled,
      setAutoCloudEnabled,
      autoBackupState,
      setAutoBackupState,
      backupFolderVersion,
      onBackupFolderChanged,
      reloadSettings,
    }),
    [
      numberFormat,
      setNumberFormat,
      defaultLandSize,
      setDefaultLandSize,
      defaultRefPrice,
      setDefaultRefPrice,
      lastBackupAt,
      setLastBackupAt,
      notificationsEnabled,
      setNotificationsEnabled,
      farmReminderEnabled,
      setFarmReminderEnabled,
      rendemenRatio,
      setRendemenRatioSetting,
      appsScriptUrl,
      setAppsScriptUrl,
      autoBackupEnabled,
      setAutoBackupEnabled,
      autoCloudEnabled,
      setAutoCloudEnabled,
      autoBackupState,
      setAutoBackupState,
      backupFolderVersion,
      onBackupFolderChanged,
      reloadSettings,
    ]
  );

  if (!isLoaded) {
    return null;
  }

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextType {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
}
