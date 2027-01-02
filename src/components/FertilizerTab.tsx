/**
 * FertilizerTab - anjuran pupuk dari luas lahan, target panen, dan status hara tanah.
 * Perhitungan dan sumber angkanya ada di utils/fertilizerPlan.ts.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { SPACING, BORDER_RADIUS, FONT_WEIGHT, SHADOW, type ThemeColors } from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { totalPlotArea, type Plot } from '../database/plotService';
import { SETTING_KEYS, getSetting, setSetting } from '../database/settingsService';
import { formatNumber } from '../utils/currency';
import { formatDate } from '../utils/dateUtil';
import {
  DEFAULT_PREFS,
  M2_PER_HA,
  ORGANIC_PER_HA,
  PACKAGES,
  YIELD_TARGETS,
  buildFertilizerPlan,
  parseFormula,
  parsePrefs,
  type FertilizerAmount,
  type FertilizerPrefs,
  type SoilLevel,
  type StageKey,
} from '../utils/fertilizerPlan';
import type { ScheduledTask } from '../utils/plantingSchedule';
import PlotPicker from './PlotPicker';

const SACK_KG = 50;
const STAGE_TITLES: Record<StageKey, string> = {
  pupuk_dasar: 'Pupuk dasar',
  pupuk_susulan_1: 'Pupuk susulan 1',
  pupuk_susulan_2: 'Pupuk susulan 2',
};
const SOIL_OPTIONS: { key: SoilLevel | null; label: string }[] = [
  { key: null, label: 'Belum tahu' },
  { key: 'rendah', label: 'Rendah' },
  { key: 'sedang', label: 'Sedang' },
  { key: 'tinggi', label: 'Tinggi' },
];
const STRAW_OPTIONS = [
  { key: false, label: 'Tidak' },
  { key: true, label: 'Ya' },
];

/** 21,5 kg: angka kecil tetap memakai koma desimal */
function kgText(kg: number): string {
  const [whole, decimal] = String(kg).split('.');
  return `${formatNumber(Number(whole))}${decimal ? `,${decimal}` : ''} kg`;
}

const describeItems = (items: FertilizerAmount[]) => items.map((i) => `${i.name} ${kgText(i.kg)}`).join(', ');

interface Props {
  plots: Plot[];
  /** Luas musim, dipakai bila belum ada petak */
  seasonAreaM2: number;
  /** Jadwal pupuk di kalender tanam untuk petak ini, bila ada */
  findTask: (plotId: number | null, key: StageKey) => ScheduledTask | undefined;
  onRecord: (plotId: number | null, key: StageKey, title: string, note: string) => void;
  onBack: () => void;
}

export default function FertilizerTab({ plots, seasonAreaM2, findTask, onRecord, onBack }: Props) {
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  const areaOf = (id: number | null) =>
    (id === null ? totalPlotArea(plots) || seasonAreaM2 : plots.find((p) => p.id === id)?.land_size_m2) || 0;
  const areaInput = (id: number | null) => (areaOf(id) > 0 ? String(Math.round(areaOf(id))) : '');

  const [plotId, setPlotId] = useState<number | null>(plots.length === 1 ? plots[0].id : null);
  const [area, setArea] = useState(() => areaInput(plots.length === 1 ? plots[0].id : null));
  const [prefs, setPrefs] = useState<FertilizerPrefs>(DEFAULT_PREFS);

  useEffect(() => {
    let mounted = true;
    getSetting(db, SETTING_KEYS.fertilizerPrefs)
      .then((value) => mounted && setPrefs(parsePrefs(value)))
      .catch((error) => console.error('Error loading fertilizer prefs:', error));
    return () => {
      mounted = false;
    };
  }, [db]);

  const change = (patch: Partial<FertilizerPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSetting(db, SETTING_KEYS.fertilizerPrefs, JSON.stringify(next)).catch((error) =>
      console.error('Error saving fertilizer prefs:', error)
    );
  };

  const areaM2 = Number(area);
  const formula = parseFormula(prefs.formula);
  const plan = buildFertilizerPlan({
    areaM2,
    target: prefs.target,
    soilP: prefs.soilP ?? 'sedang',
    soilK: prefs.soilK ?? 'sedang',
    straw: prefs.straw,
    pack: prefs.pack,
    formula,
  });
  const soilUnknown = prefs.soilP === null || prefs.soilK === null;
  const usesKcl = prefs.pack !== 'npk_15_10_12';

  const chips = <T,>(label: string, options: { key: T; label: string }[], value: T, onPick: (key: T) => void) => (
    <>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.chips}>
        {options.map((o) => {
          const active = o.key === value;
          return (
            <TouchableOpacity
              key={String(o.key)}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onPick(o.key)}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={`${label}: ${o.label}`}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{o.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </>
  );

  return (
    <View>
      <TouchableOpacity style={styles.back} onPress={onBack} accessibilityRole="button">
        <Text style={styles.link}>‹ Jadwal tanam</Text>
      </TouchableOpacity>

      <View style={styles.card}>
        <Text style={styles.title}>🧮 Anjuran Pupuk</Text>
        <PlotPicker
          plots={plots}
          selectedPlotId={plotId}
          onChange={(id) => {
            setPlotId(id);
            setArea(areaInput(id));
          }}
        />
        <Text style={styles.label}>Luas lahan (m²)</Text>
        <TextInput
          style={styles.input}
          value={area}
          onChangeText={(t) => setArea(t.replace(/\D/g, ''))}
          placeholder="Mis. 1400"
          placeholderTextColor={colors.textLight}
          keyboardType="number-pad"
          maxLength={7}
          accessibilityLabel="Luas lahan dalam meter persegi"
        />

        {chips('Hasil panen biasanya, per hektar', YIELD_TARGETS, prefs.target, (target) => change({ target }))}
        {areaM2 > 0 && (
          <Text style={styles.hint}>
            Untuk luas ini, 5 ton per hektar sama dengan {kgText(Math.round((areaM2 / M2_PER_HA) * 5000))} gabah, dan 6 ton
            sama dengan {kgText(Math.round((areaM2 / M2_PER_HA) * 6000))}.
          </Text>
        )}

        {chips('Pupuk yang dipakai', PACKAGES, prefs.pack, (pack) => change({ pack }))}
        {prefs.pack === 'npk_lain' && (
          <>
            <Text style={styles.label}>Angka N-P-K di karung</Text>
            <TextInput
              style={styles.input}
              value={prefs.formula}
              onChangeText={(t) => change({ formula: t.replace(/[^\d,.-]/g, '') })}
              placeholder="16-16-16"
              placeholderTextColor={colors.textLight}
              maxLength={20}
              accessibilityLabel="Angka N-P-K di karung"
            />
            {!formula && <Text style={styles.error}>Isi tiga angka dengan tanda hubung, mis. 16-16-16.</Text>}
          </>
        )}

        {chips('Hara P di tanah', SOIL_OPTIONS, prefs.soilP, (soilP) => change({ soilP }))}
        {chips('Hara K di tanah', SOIL_OPTIONS, prefs.soilK, (soilK) => change({ soilK }))}
        {soilUnknown && (
          <Text style={styles.hint}>
            Yang belum tahu dihitung sebagai sedang. Penyuluh bisa mengeceknya dengan perangkat uji tanah sawah (PUTS).
          </Text>
        )}
        {usesKcl &&
          chips('Jerami dikomposkan ke sawah?', STRAW_OPTIONS, prefs.straw, (straw) => change({ straw }))}
      </View>

      {!plan ? (
        <Text style={styles.empty}>
          {areaM2 > 0 ? 'Lengkapi angka N-P-K untuk melihat anjurannya.' : 'Isi luas lahan untuk melihat anjurannya.'}
        </Text>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.subtitle}>Kebutuhan semusim</Text>
            {plan.totals.map((t) => (
              <View key={t.name} style={styles.totalRow}>
                <Text style={styles.item}>{t.name}</Text>
                <View style={styles.totalRight}>
                  <Text style={styles.total}>{kgText(t.kg)}</Text>
                  {t.kg >= SACK_KG && (
                    <Text style={styles.meta}>
                      sekitar {String(Math.round((t.kg / SACK_KG) * 10) / 10).replace('.', ',')} karung {SACK_KG} kg
                    </Text>
                  )}
                </View>
              </View>
            ))}
            <Text style={styles.meta}>Per hektar: {describeItems(plan.perHa)}.</Text>
            <Text style={styles.meta}>
              Ditambah pupuk organik minimal {kgText(Math.round((areaM2 / M2_PER_HA) * ORGANIC_PER_HA))} semusim bila tersedia.
            </Text>
          </View>

          {plan.stages.map((stage) => {
            const task = findTask(plotId, stage.key);
            const title = STAGE_TITLES[stage.key];
            if (stage.items.length === 0) return null;
            return (
              <View key={stage.key} style={styles.card}>
                <Text style={styles.subtitle}>{title}</Text>
                <Text style={styles.meta}>
                  {stage.days[0]} sampai {stage.days[1]} hari setelah tanam
                  {task ? ` · ${formatDate(task.startDate)} – ${formatDate(task.endDate)}` : ''}
                </Text>
                {stage.items.map((i) => (
                  <View key={i.name} style={styles.totalRow}>
                    <Text style={styles.item}>{i.name}</Text>
                    <Text style={styles.total}>{kgText(i.kg)}</Text>
                  </View>
                ))}
                {stage.onlyIfPale && (
                  <Text style={styles.item}>Beri hanya bila daun masih hijau pucat. Bila sudah hijau tua, tidak perlu.</Text>
                )}
                {task?.doneDate ? (
                  <Text style={styles.done}>✅ Dikerjakan {formatDate(task.doneDate)}</Text>
                ) : (
                  <TouchableOpacity
                    style={styles.record}
                    onPress={() => onRecord(plotId, stage.key, title, describeItems(stage.items))}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={`Catat ${title}`}
                  >
                    <Text style={styles.link}>📝 Catat di jurnal</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}

          <Text style={styles.warning}>
            Jangan menambah urea melebihi anjuran: tanaman jadi rentan wereng dan blas. Bila akar coklat seperti karat
            (asem-aseman), tunda urea dulu.
          </Text>
          <Text style={styles.hint}>
            {prefs.pack === 'npk_15_10_12' && 'Dosis mengikuti tabel Permentan 13/2022. '}
            {prefs.pack === 'tunggal' &&
              'Dosis mengikuti Permentan 13/2022. Potongan KCl karena jerami mengikuti aturan lama (2007). '}
            {prefs.pack === 'npk_15_15_15' &&
              'Dosis disesuaikan dari tabel aturan lama (Permentan 40/2007), karena aturan 2022 tidak memuat NPK 15-15-15. '}
            {prefs.pack === 'npk_lain' &&
              'Dihitung app dari kebutuhan hara Permentan 13/2022, bukan dari tabel resmi. '}
            {prefs.pack === 'npk_15_10_12' && prefs.soilK === 'rendah' &&
              'Tabel itu tidak menambah KCl walau hara K rendah, jadi tanyakan ke penyuluh. '}
            Pemerintah menetapkan dosis per kecamatan. Bila angka penyuluh berbeda, ikuti penyuluh. Waktunya untuk tanam
            pindah, bukan sebar langsung.
          </Text>
        </>
      )}
    </View>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    back: { minHeight: 44, justifyContent: 'center' },
    link: { fontSize: fs.sm, fontWeight: FONT_WEIGHT.semibold, color: colors.primaryDark },
    card: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.md,
      marginBottom: SPACING.md,
      ...SHADOW.md,
    },
    title: { fontSize: fs.lg, fontWeight: FONT_WEIGHT.bold, color: colors.text, marginBottom: SPACING.sm },
    subtitle: { fontSize: fs.md, fontWeight: FONT_WEIGHT.bold, color: colors.text },
    label: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.text,
      marginTop: SPACING.md,
      marginBottom: SPACING.xs,
    },
    input: {
      minHeight: 48,
      backgroundColor: colors.background,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingHorizontal: SPACING.md,
      fontSize: fs.md,
      color: colors.text,
    },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
    chip: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.full,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    chipActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
    chipText: { fontSize: fs.sm, color: colors.textSecondary },
    chipTextActive: { color: colors.primaryDark, fontWeight: FONT_WEIGHT.semibold },
    hint: { fontSize: fs.xs, color: colors.textSecondary, lineHeight: 18, marginTop: SPACING.xs, marginBottom: SPACING.sm },
    error: { fontSize: fs.xs, color: colors.danger, marginTop: SPACING.xs },
    empty: { fontSize: fs.sm, color: colors.textSecondary, textAlign: 'center', marginVertical: SPACING.md },
    totalRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 36,
      gap: SPACING.md,
    },
    totalRight: { alignItems: 'flex-end' },
    total: { fontSize: fs.md, fontWeight: FONT_WEIGHT.bold, color: colors.primaryDark },
    item: { fontSize: fs.sm, color: colors.text, lineHeight: 21 },
    meta: { fontSize: fs.xs, color: colors.textSecondary, lineHeight: 18, marginTop: 2 },
    done: { fontSize: fs.sm, fontWeight: FONT_WEIGHT.semibold, color: colors.primaryDark, marginTop: SPACING.sm },
    record: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
      marginTop: SPACING.sm,
    },
    warning: {
      fontSize: fs.sm,
      color: colors.text,
      lineHeight: 20,
      backgroundColor: colors.warningLight,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm,
      marginBottom: SPACING.sm,
      overflow: 'hidden',
    },
  });
