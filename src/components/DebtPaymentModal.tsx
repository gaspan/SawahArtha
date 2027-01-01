import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
  ScrollView,
} from 'react-native';
import {
  SPACING,
  BORDER_RADIUS,
  FONT_WEIGHT,
  SHADOW,
  type ThemeColors,
} from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { formatCurrencyInput, formatIDR } from '../utils/currency';
import { getDebtBalance, type Debt } from '../database/debtService';
import { toLocalDateString, isValidDateString } from '../utils/dateUtil';
import DateField from './DateField';

interface Props {
  visible: boolean;
  debt: Debt | null;
  onSave: (debtId: number, amount: number, paymentDate: string, note?: string) => Promise<void>;
  onClose: () => void;
}

export default function DebtPaymentModal({ visible, debt, onSave, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  const [amountDisplay, setAmountDisplay] = useState('');
  const [amountValue, setAmountValue] = useState(0);
  const [paymentDate, setPaymentDate] = useState('');
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const isDateValid = isValidDateString(paymentDate);
  // Bunga dihitung sampai tanggal pembayaran, bukan tanggal pencatatan.
  const balance = debt ? getDebtBalance(debt, isDateValid ? paymentDate : undefined) : null;
  const maxAmount = balance?.remaining ?? 0;

  useEffect(() => {
    if (visible && debt) {
      setAmountDisplay('');
      setAmountValue(0);
      setPaymentDate(toLocalDateString());
      setNote('');
    }
  }, [visible, debt]);

  const handleAmountChange = useCallback((text: string) => {
    const { display, value } = formatCurrencyInput(text);
    setAmountDisplay(display);
    setAmountValue(value);
  }, []);

  const isValid = amountValue > 0 && amountValue <= maxAmount && isDateValid;

  const handleSave = useCallback(async () => {
    if (!debt || !isValid) return;
    try {
      setIsSaving(true);
      await onSave(debt.id, amountValue, paymentDate, note.trim() || undefined);
      onClose();
    } catch {
      Alert.alert('Error', 'Gagal mencatat pembayaran.');
    } finally {
      setIsSaving(false);
    }
  }, [debt, isValid, amountValue, paymentDate, note, onSave, onClose]);

  if (!debt || !balance) return null;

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
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
        />

        <View style={styles.card}>
          <Text style={styles.title}>
            {debt.type === 'loan_in' ? 'Bayar Cicilan' : 'Catat Penerimaan'}
          </Text>
          <Text style={styles.subtitle}>{debt.counterparty}</Text>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{balance.interest > 0 ? 'Total (pokok + bunga)' : 'Total'}</Text>
            <Text style={styles.infoValue}>{formatIDR(balance.totalOwed)}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Sudah Dibayar</Text>
            <Text style={styles.infoValue}>{formatIDR(debt.paid_amount)}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Sisa</Text>
            <Text style={styles.infoValueHighlight}>{formatIDR(maxAmount)}</Text>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Jumlah Pembayaran</Text>
            <View style={styles.inputWrapper}>
              <View style={styles.currencyPrefix}>
                <Text style={styles.currencyPrefixText}>Rp</Text>
              </View>
              <TextInput
                style={styles.amountInput}
                placeholder="0"
                placeholderTextColor={colors.textLight}
                value={amountDisplay}
                onChangeText={handleAmountChange}
                keyboardType="numeric"
                maxLength={15}
                autoFocus
              />
            </View>
            {amountValue > maxAmount && (
              <Text style={styles.errorText}>
                Maksimum: {formatIDR(maxAmount)}
              </Text>
            )}
          </View>

          <DateField label="Tanggal Pembayaran" value={paymentDate} onChange={setPaymentDate} />

          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>Catatan</Text>
              <Text style={styles.optionalBadge}>opsional</Text>
            </View>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="e.g., Cicilan ke-2"
              placeholderTextColor={colors.textLight}
              value={note}
              onChangeText={setNote}
              multiline
              numberOfLines={2}
              maxLength={100}
              textAlignVertical="top"
            />
          </View>

          </ScrollView>

          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={onClose}
              activeOpacity={0.7}
              disabled={isSaving}
            >
              <Text style={styles.cancelButtonText}>Batal</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveButton, (!isValid || isSaving) && styles.saveButtonDisabled]}
              onPress={handleSave}
              activeOpacity={0.7}
              disabled={!isValid || isSaving}
            >
              <Text style={styles.saveButtonText}>
                {isSaving ? '...' : 'Simpan'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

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
    width: '90%',
    maxWidth: 380,
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderRadius: BORDER_RADIUS.xl,
    padding: SPACING.lg,
    ...SHADOW.lg,
  },
  title: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: fs.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: SPACING.md,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    backgroundColor: colors.background,
    borderRadius: BORDER_RADIUS.sm,
    marginBottom: SPACING.xs,
  },
  infoLabel: {
    fontSize: fs.xs,
    color: colors.textSecondary,
  },
  infoValue: {
    fontSize: fs.sm,
    fontWeight: FONT_WEIGHT.medium,
    color: colors.text,
  },
  infoValueHighlight: {
    fontSize: fs.sm,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.primaryDark,
  },
  fieldGroup: {
    marginBottom: SPACING.sm + 2,
  },
  label: {
    fontSize: fs.xs + 1,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.textSecondary,
    marginBottom: SPACING.xs,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  optionalBadge: {
    fontSize: 10,
    color: colors.textLight,
    backgroundColor: colors.borderLight,
    paddingHorizontal: SPACING.xs + 2,
    paddingVertical: 1,
    borderRadius: BORDER_RADIUS.full,
  },
  input: {
    height: 46,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: BORDER_RADIUS.md,
    paddingHorizontal: SPACING.md,
    fontSize: fs.md,
    color: colors.text,
    backgroundColor: colors.background,
    textAlign: 'center',
  },
  textArea: {
    height: 56,
    paddingTop: SPACING.sm,
    textAlign: 'left',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  currencyPrefix: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderTopLeftRadius: BORDER_RADIUS.md - 1,
    borderBottomLeftRadius: BORDER_RADIUS.md - 1,
    alignSelf: 'stretch',
    minWidth: 45,
  },
  currencyPrefixText: {
    fontSize: fs.sm,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.primaryDark,
  },
  amountInput: {
    flex: 1,
    fontSize: fs.lg,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.text,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    minHeight: 46,
  },
  errorText: {
    fontSize: fs.xs,
    color: colors.danger,
    marginTop: 2,
    textAlign: 'right',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  cancelButton: {
    flex: 1,
    height: 46,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    fontSize: fs.sm,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.textSecondary,
  },
  saveButton: {
    flex: 1,
    height: 46,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    fontSize: fs.sm,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.textInverse,
  },
});
