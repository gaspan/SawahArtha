/**
 * NewSeasonModal - Create New Farming Season
 *
 * A premium modal dialog for entering a new season code.
 * Features a semi-transparent dark backdrop, centered white card,
 * TextInput with placeholder, and dual action buttons.
 * The 'Simpan' button is disabled when the input is empty.
 * Uses fade animation for smooth open/close transitions.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import {
  SPACING,
  BORDER_RADIUS,
  FONT_WEIGHT,
  SHADOW,
  type ThemeColors,
} from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useSettings } from '../context/SettingsContext';
import { useSeason } from '../context/SeasonContext';
import { getCarryPreview, type CarryPreview, type CarrySelection } from '../database/carryoverService';
import { formatIDR } from '../utils/currency';

const CARRY_ALL: CarrySelection = { plots: true, stock: true, debts: true };
const num = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });

interface Props {
  visible: boolean;
  onClose: () => void;
  onSave: (seasonCode: string, landSizeM2: number, carry: CarrySelection) => void;
}

const NewSeasonModal: React.FC<Props> = ({ visible, onClose, onSave }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { defaultLandSize } = useSettings();
  const db = useSQLiteContext();
  const { selectedSeason, seasons } = useSeason();
  const [carry, setCarry] = useState<CarrySelection>(CARRY_ALL);
  const [preview, setPreview] = useState<CarryPreview | null>(null);

  const [seasonCode, setSeasonCode] = useState('');
  const [landSize, setLandSize] = useState('');

  // Reset inputs when modal opens/closes
  useEffect(() => {
    if (!visible) {
      setSeasonCode('');
      setLandSize('');
    } else {
      setLandSize(defaultLandSize > 0 ? String(defaultLandSize) : '');
    }
  }, [visible, defaultLandSize]);

  // Hitung saldo musim yang sedang dibuka setiap kali form dibuka
  useEffect(() => {
    if (!visible) return;
    let current = true;
    setCarry(CARRY_ALL);
    setPreview(null);
    getCarryPreview(db, selectedSeason)
      .then((p) => current && setPreview(p))
      .catch((error) => console.error('Error loading carry preview:', error));
    return () => {
      current = false;
    };
  }, [visible, db, selectedSeason]);

  const options: { key: keyof CarrySelection; label: string; detail: string }[] = [];
  if (preview && preview.plotCount > 0) {
    options.push({
      key: 'plots',
      label: 'Petak lahan',
      detail: `${preview.plotCount} petak · ${num(preview.plotAreaM2)} m²`,
    });
  }
  if (preview && preview.stockKg > 0) {
    options.push({
      key: 'stock',
      label: 'Sisa gabah',
      detail: `${num(preview.stockKg)} kg GKG${
        preview.stockPrice > 0 ? ` · dinilai ${formatIDR(preview.stockPrice)}/kg` : ' · belum ada harga acuan'
      }`,
    });
  }
  if (preview && preview.loanCount + preview.receivableCount > 0) {
    options.push({
      key: 'debts',
      label: 'Hutang & piutang belum lunas',
      detail: [
        preview.loanCount > 0 && `${preview.loanCount} hutang, sisa ${formatIDR(preview.loanRemaining)}`,
        preview.receivableCount > 0 &&
          `${preview.receivableCount} piutang, sisa ${formatIDR(preview.receivableRemaining)}`,
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }
  const staysBehind = [
    preview && preview.unpaidExpenses > 0 && `pengeluaran belum dibayar ${formatIDR(preview.unpaidExpenses)}`,
    preview && preview.unpaidSales > 0 && `penjualan belum dibayar ${formatIDR(preview.unpaidSales)}`,
  ].filter(Boolean);

  const trimmed = seasonCode.trim();
  const isDuplicate = seasons.some((s) => s.season_code === trimmed);

  const handleSave = () => {
    const parsedSize = parseFloat(landSize);
    if (!isSaveDisabled) onSave(trimmed, parsedSize, carry);
  };

  const isSaveDisabled =
    trimmed.length === 0 ||
    isDuplicate ||
    preview === null ||
    isNaN(parseFloat(landSize)) ||
    parseFloat(landSize) <= 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Backdrop */}
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
        />

        {/* Modal Card */}
        <View style={styles.card}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
          {/* Icon */}
          <View style={styles.iconContainer}>
            <Text style={styles.icon}>🌾</Text>
          </View>

          {/* Title & Subtitle */}
          <Text style={styles.title}>Mulai Musim Tanam Baru</Text>
          <Text style={styles.subtitle}>Masukkan rincian musim baru</Text>

          {/* TextInput Kode Musim */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Kode Musim Tanam</Text>
            <TextInput
              style={styles.input}
              value={seasonCode}
              onChangeText={setSeasonCode}
              placeholder="e.g., MT-2026-2"
              placeholderTextColor={colors.textLight}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={20}
              returnKeyType="next"
            />
            {isDuplicate && <Text style={styles.errorText}>Kode musim ini sudah dipakai.</Text>}
          </View>

          {/* TextInput Luas Lahan */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Luas Lahan (m²)</Text>
            <TextInput
              style={styles.input}
              value={landSize}
              onChangeText={(text) => setLandSize(text.replace(/[^0-9.]/g, ''))}
              placeholder="e.g., 1400"
              placeholderTextColor={colors.textLight}
              keyboardType="decimal-pad"
              maxLength={10}
              returnKeyType="done"
              onSubmitEditing={handleSave}
            />
          </View>

          {/* Helper Text */}
          <Text style={styles.helperText}>
            Luas lahan digunakan untuk menghitung produktivitas pertanian Anda.
          </Text>

          {options.length > 0 && (
            <View style={styles.carrySection}>
              <Text style={styles.carryTitle}>Bawa dari {selectedSeason}</Text>
              {options.map(({ key, label, detail }) => (
                <TouchableOpacity
                  key={key}
                  style={styles.carryRow}
                  onPress={() => setCarry((c) => ({ ...c, [key]: !c[key] }))}
                  activeOpacity={0.7}
                  accessibilityRole="checkbox"
                  accessibilityLabel={label}
                  accessibilityState={{ checked: carry[key] }}
                >
                  <View style={[styles.checkbox, carry[key] && styles.checkboxOn]}>
                    {carry[key] && <Text style={styles.checkmark}>✓</Text>}
                  </View>
                  <View style={styles.carryInfo}>
                    <Text style={styles.carryLabel}>{label}</Text>
                    <Text style={styles.carryDetail}>{detail}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
          {staysBehind.length > 0 && (
            <Text style={styles.stayNote}>
              Tetap di {selectedSeason}: {staysBehind.join(' dan ')}. Tandai lunas dari musim itu.
            </Text>
          )}
          </ScrollView>

          {/* Action Buttons */}
          <View style={styles.buttonRow}>
            {/* Batal Button */}
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={onClose}
              activeOpacity={0.7}
            >
              <Text style={styles.cancelButtonText}>Batal</Text>
            </TouchableOpacity>

            {/* Simpan Button */}
            <TouchableOpacity
              style={[
                styles.saveButton,
                isSaveDisabled && styles.saveButtonDisabled,
              ]}
              onPress={handleSave}
              activeOpacity={0.7}
              disabled={isSaveDisabled}
            >
              <Text
                style={[
                  styles.saveButtonText,
                  isSaveDisabled && styles.saveButtonTextDisabled,
                ]}
              >
                Simpan
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  card: {
    width: '85%',
    maxWidth: 380,
    backgroundColor: colors.surface,
    borderRadius: BORDER_RADIUS.xl,
    padding: SPACING.lg,
    maxHeight: '90%',
    ...SHADOW.lg,
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollContent: {
    alignItems: 'center',
  },
  errorText: {
    fontSize: fs.xs,
    color: colors.danger,
    marginTop: 4,
    paddingLeft: 4,
  },
  carrySection: {
    width: '100%',
    marginBottom: SPACING.md,
  },
  carryTitle: {
    fontSize: fs.sm,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.text,
    marginBottom: SPACING.xs,
  },
  carryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: 52,
    paddingVertical: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: BORDER_RADIUS.sm,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkmark: {
    fontSize: fs.sm,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.textInverse,
  },
  carryInfo: {
    flex: 1,
  },
  carryLabel: {
    fontSize: fs.sm,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.text,
  },
  carryDetail: {
    fontSize: fs.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
  stayNote: {
    width: '100%',
    fontSize: fs.xs,
    color: colors.textSecondary,
    marginBottom: SPACING.md,
  },
  iconContainer: {
    width: 64,
    height: 64,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  icon: {
    fontSize: 32,
  },
  title: {
    fontSize: fs.xl,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.text,
    textAlign: 'center',
    marginBottom: SPACING.xs,
  },
  subtitle: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.normal,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: SPACING.lg,
  },
  inputContainer: {
    width: '100%',
    marginBottom: SPACING.sm,
  },
  inputLabel: {
    fontSize: fs.xs,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.textSecondary,
    marginBottom: 6,
    alignSelf: 'flex-start',
    paddingLeft: 4,
  },
  input: {
    width: '100%',
    height: 52,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: BORDER_RADIUS.md,
    paddingHorizontal: SPACING.md,
    fontSize: fs.lg,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.text,
    backgroundColor: colors.background,
    textAlign: 'center',
    letterSpacing: 1,
  },
  helperText: {
    fontSize: fs.xs,
    color: colors.textLight,
    textAlign: 'center',
    marginBottom: SPACING.lg,
  },
  buttonRow: {
    flexDirection: 'row',
    width: '100%',
    gap: SPACING.sm,
  },
  cancelButton: {
    flex: 1,
    height: 48,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.textSecondary,
  },
  saveButton: {
    flex: 1,
    height: 48,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOW.sm,
  },
  saveButtonDisabled: {
    backgroundColor: colors.primaryMuted,
    ...SHADOW.sm,
    shadowOpacity: 0,
    elevation: 0,
  },
  saveButtonText: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.textInverse,
  },
  saveButtonTextDisabled: {
    color: colors.surface,
    opacity: 0.7,
  },
});

export default NewSeasonModal;
