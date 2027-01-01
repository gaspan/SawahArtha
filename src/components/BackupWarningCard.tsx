/**
 * BackupWarningCard - peringatan di Dashboard bila backup otomatis gagal
 */
import React from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { SPACING, BORDER_RADIUS, FONT_WEIGHT, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../context/ThemeContext';
import { useSettings } from '../context/SettingsContext';
import { backupWarning } from '../utils/autoBackup';

export default function BackupWarningCard() {
  const styles = useThemedStyles(makeStyles);
  const { autoBackupEnabled, autoCloudEnabled, autoBackupState } = useSettings();
  const failed = autoBackupEnabled ? backupWarning(autoBackupState, new Date()) : null;
  if (!failed || (failed === 'cloud' && !autoCloudEnabled)) return null;

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={() => router.push('/settings')}
      activeOpacity={0.7}
      accessibilityRole="button"
    >
      <Text style={styles.title}>⚠️ Backup otomatis gagal</Text>
      <Text style={styles.text}>
        {failed === 'folder'
          ? 'Folder backup tidak bisa ditulisi. Ketuk untuk memilih folder lagi di Pengaturan.'
          : 'Sudah 3 hari tidak terkirim ke cloud. Ketuk untuk memeriksanya di Pengaturan.'}
      </Text>
    </TouchableOpacity>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.warningLight,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.md,
      marginHorizontal: SPACING.md,
      marginBottom: SPACING.md,
      gap: SPACING.xs,
    },
    title: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.bold,
      color: colors.text,
    },
    text: {
      fontSize: fs.xs,
      color: colors.text,
      lineHeight: 18,
    },
  });
