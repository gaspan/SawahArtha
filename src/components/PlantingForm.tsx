/**
 * PlantingForm - tanggal tanam, varietas, dan umur untuk menyusun kalender tanam
 */
import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity } from 'react-native';
import {
  SPACING,
  BORDER_RADIUS,
  FONT_WEIGHT,
  type ThemeColors,
} from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { Plot } from '../database/plotService';
import type { Planting, PlantingInput } from '../database/plantingService';
import {
  VARIETIES,
  DEFAULT_SEEDLING_AGE,
  MATURITY_RANGE,
  SEEDLING_AGE_RANGE,
  estimateHarvestDate,
} from '../utils/plantingSchedule';
import { formatDate, toLocalDateString } from '../utils/dateUtil';
import DateField from './DateField';
import PlotPicker from './PlotPicker';

interface Props {
  plots: Plot[];
  initial?: Planting;
  /** Tanggal awal, mis. dari catatan Tanam yang sudah ada di jurnal */
  defaultDate?: string;
  /** Tanam sudah tercatat di jurnal, jadi tanggalnya tidak boleh di masa depan */
  planted?: boolean;
  onSubmit: (input: PlantingInput) => Promise<void>;
}

const OTHER = 'Lainnya';
const inRange = (n: number, r: { min: number; max: number }) => n >= r.min && n <= r.max;

export default function PlantingForm({ plots, initial, defaultDate, planted, onSubmit }: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const known = VARIETIES.some((v) => v.name === initial?.variety);

  const [date, setDate] = useState(initial?.planting_date ?? defaultDate ?? toLocalDateString());
  const [choice, setChoice] = useState(initial ? (known ? initial.variety : OTHER) : '');
  const [customName, setCustomName] = useState(initial && !known ? initial.variety : '');
  const [maturity, setMaturity] = useState(initial ? String(initial.maturity_days) : '');
  const [seedlingAge, setSeedlingAge] = useState(String(initial?.seedling_age ?? DEFAULT_SEEDLING_AGE));
  const [plotId, setPlotId] = useState<number | null>(initial?.plot_id ?? null);
  const [saving, setSaving] = useState(false);

  const variety = choice === OTHER ? customName.trim() : choice;
  const maturityDays = parseInt(maturity, 10) || 0;
  const seedlingDays = seedlingAge === '' ? -1 : parseInt(seedlingAge, 10);
  const maturityOk = inRange(maturityDays, MATURITY_RANGE);
  const seedlingOk = inRange(seedlingDays, SEEDLING_AGE_RANGE);
  const isValid = variety !== '' && maturityOk && seedlingOk;

  const pick = (name: string) => {
    setChoice(name);
    setMaturity(String(VARIETIES.find((v) => v.name === name)?.maturityDays ?? ''));
  };

  const submit = async () => {
    setSaving(true);
    try {
      await onSubmit({
        plot_id: plotId,
        variety,
        planting_date: date,
        maturity_days: maturityDays,
        seedling_age: seedlingDays,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <DateField label="Tanggal Tanam" value={date} onChange={setDate} allowFuture={!planted} />

      <Text style={styles.label}>Varietas</Text>
      <View style={styles.chipRow}>
        {[...VARIETIES.map((v) => v.name), OTHER].map((name) => {
          const active = choice === name;
          return (
            <TouchableOpacity
              key={name}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => pick(name)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{name}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {choice === OTHER && (
        <TextInput
          style={styles.input}
          value={customName}
          onChangeText={setCustomName}
          placeholder="Nama varietas, mis. Inpari 32"
          placeholderTextColor={colors.textLight}
          maxLength={40}
        />
      )}

      <Text style={styles.label}>Umur varietas sejak sebar (hari)</Text>
      <TextInput
        style={styles.input}
        value={maturity}
        onChangeText={(t) => setMaturity(t.replace(/\D/g, ''))}
        placeholder="Lihat label benih, mis. 115"
        placeholderTextColor={colors.textLight}
        keyboardType="number-pad"
        maxLength={3}
      />
      {maturity !== '' && !maturityOk && (
        <Text style={styles.error}>Isi antara {MATURITY_RANGE.min} dan {MATURITY_RANGE.max} hari.</Text>
      )}

      <Text style={styles.label}>Umur bibit saat ditanam (hari)</Text>
      <TextInput
        style={styles.input}
        value={seedlingAge}
        onChangeText={(t) => setSeedlingAge(t.replace(/\D/g, ''))}
        placeholder="21"
        placeholderTextColor={colors.textLight}
        keyboardType="number-pad"
        maxLength={2}
      />
      {seedlingAge !== '' && !seedlingOk ? (
        <Text style={styles.error}>Isi antara {SEEDLING_AGE_RANGE.min} dan {SEEDLING_AGE_RANGE.max} hari.</Text>
      ) : (
        <Text style={styles.hint}>
          Isi 0 untuk sebar langsung. Jadwal pupuk memakai acuan tanam pindah, jadi sesuaikan bila sebar langsung.
        </Text>
      )}

      <PlotPicker plots={plots} selectedPlotId={plotId} onChange={setPlotId} />

      {isValid && (
        <View style={styles.preview}>
          <Text style={styles.previewText}>
            🌾 Perkiraan panen sekitar{' '}
            {formatDate(
              estimateHarvestDate({
                planting_date: date,
                maturity_days: maturityDays,
                seedling_age: seedlingDays,
              })
            )}
          </Text>
        </View>
      )}

      <TouchableOpacity
        style={[styles.submit, (!isValid || saving) && styles.submitDisabled]}
        onPress={submit}
        disabled={!isValid || saving}
        activeOpacity={0.8}
        accessibilityRole="button"
      >
        <Text style={styles.submitText}>{initial ? '💾 Simpan Perubahan' : '💾 Buat Jadwal'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    container: {
      padding: SPACING.lg,
      paddingTop: SPACING.sm,
    },
    label: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.text,
      marginBottom: SPACING.sm,
      marginTop: SPACING.sm,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    chip: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.full,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    chipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    chipText: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.medium,
      color: colors.textSecondary,
    },
    chipTextActive: {
      color: colors.primaryDark,
    },
    input: {
      minHeight: 48,
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1.5,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      fontSize: fs.md,
      color: colors.text,
    },
    hint: {
      fontSize: fs.xs,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
      marginBottom: SPACING.sm,
      lineHeight: 18,
    },
    error: {
      fontSize: fs.xs,
      color: colors.danger,
      marginTop: SPACING.xs,
    },
    preview: {
      marginTop: SPACING.md,
      padding: SPACING.md,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.primaryLight,
    },
    previewText: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.primaryDark,
    },
    submit: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.primary,
      marginTop: SPACING.md,
    },
    submitDisabled: {
      opacity: 0.4,
    },
    submitText: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.bold,
      color: colors.textInverse,
    },
  });
