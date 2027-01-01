import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import {
  SPACING,
  BORDER_RADIUS,
  FONT_WEIGHT,
  SHADOW,
  type ThemeColors,
} from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import {
  calculateGKG,
  calculateGacongWeight,
  calculateNetGKP,
  calculateMaroHarvest,
  isValidSharePercent,
  isZakatWajib,
  calculateZakatKg,
  resolveGKG,
  isRecordEstimatedGKG,
  GACONG_BERAT,
  GACONG_PEMBAGIAN,
  HARVEST_MANDIRI,
  HARVEST_MARO,
  GRAIN_GKP,
  GRAIN_GKG,
  getNisabGKG,
  type GacongType,
  type HarvestMethod,
  type GrainUnit,
} from '../utils/zakat';
import { usePlots } from '../hooks/usePlots';
import PlotPicker from './PlotPicker';
import DateField from './DateField';
import { toLocalDateString } from '../utils/dateUtil';
import type { Income, IncomeUpdate } from '../database/incomeService';

interface IncomeFormProps {
  /** Isi untuk mode edit; form dipasang ulang per catatan. */
  initial?: Income;
  onSubmit: (data: IncomeUpdate) => void | Promise<void>;
}

interface RadioOption<T extends string> {
  value: T;
  label: string;
}

function cleanDecimalInput(text: string): string | null {
  const normalized = text.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const parts = normalized.split('.');
  if (parts.length > 2) return null;
  return normalized;
}

function formatKg(value: number): string {
  return value.toLocaleString('id-ID', { maximumFractionDigits: 1 });
}

function RadioGroup<T extends string>({
  options,
  value,
  onChange,
  styles,
}: {
  options: RadioOption<T>[];
  value: T;
  onChange: (next: T) => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={styles.radioRow}>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <TouchableOpacity
            key={opt.value}
            style={[styles.radioOption, active && styles.radioOptionActive]}
            onPress={() => onChange(opt.value)}
            activeOpacity={0.7}
          >
            <View style={styles.radioCircle}>
              {active && <View style={styles.radioDot} />}
            </View>
            <Text style={[styles.radioLabel, active && styles.radioLabelActive]}>
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const HARVEST_METHOD_OPTIONS: RadioOption<HarvestMethod>[] = [
  { value: HARVEST_MANDIRI, label: 'Panen Sendiri' },
  { value: HARVEST_MARO, label: 'Maro / Bagi Hasil' },
];

const GRAIN_UNIT_OPTIONS: RadioOption<GrainUnit>[] = [
  { value: GRAIN_GKP, label: 'GKP (Basah)' },
  { value: GRAIN_GKG, label: 'GKG (Kering)' },
];

const GACONG_TYPE_OPTIONS: RadioOption<GacongType>[] = [
  { value: GACONG_BERAT, label: 'Berat (kg)' },
  { value: GACONG_PEMBAGIAN, label: 'Pembagian (1/n)' },
];

export default function IncomeForm({ initial, onSubmit }: IncomeFormProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { plots } = usePlots();

  const [harvestMethod, setHarvestMethod] = useState<HarvestMethod>(initial?.harvest_method ?? HARVEST_MANDIRI);
  const [grainUnit, setGrainUnit] = useState<GrainUnit>(initial?.grain_unit ?? GRAIN_GKP);
  const [weightInput, setWeightInput] = useState(
    initial ? String(initial.gross_weight || initial.gkp_weight) : '',
  );
  const [gacongType, setGacongType] = useState<GacongType>(
    initial?.gacong_type === GACONG_PEMBAGIAN ? GACONG_PEMBAGIAN : GACONG_BERAT,
  );
  const [gacongInput, setGacongInput] = useState(initial?.gacong_input ? String(initial.gacong_input) : '');
  const [sharePercentInput, setSharePercentInput] = useState(
    initial?.harvest_method === HARVEST_MARO ? String(initial.share_percent) : '50',
  );
  const [gkgInput, setGkgInput] = useState(
    initial && initial.grain_unit !== GRAIN_GKG && !isRecordEstimatedGKG(initial)
      ? String(initial.gkg_weight)
      : '',
  );
  const [selectedPlotId, setSelectedPlotId] = useState<number | null>(initial?.plot_id ?? null);
  const [date, setDate] = useState(initial?.date ?? toLocalDateString());

  const isMaro = harvestMethod === HARVEST_MARO;
  const effectiveUnit: GrainUnit = isMaro ? grainUnit : GRAIN_GKP;
  const unitLabel = effectiveUnit === GRAIN_GKG ? 'GKG' : 'GKP';

  const grossWeight = useMemo(() => {
    const parsed = parseFloat(weightInput);
    return isNaN(parsed) ? 0 : parsed;
  }, [weightInput]);

  const gacongValue = useMemo(() => {
    const parsed = parseFloat(gacongInput);
    return isNaN(parsed) ? 0 : parsed;
  }, [gacongInput]);

  const sharePercent = useMemo(() => {
    const parsed = parseFloat(sharePercentInput);
    return isNaN(parsed) ? 0 : parsed;
  }, [sharePercentInput]);

  const calc = useMemo(() => {
    if (!isMaro) {
      const gacongWeight = calculateGacongWeight(grossWeight, gacongType, gacongValue);
      const netGKP = calculateNetGKP(grossWeight, gacongWeight);
      const estimatedGKG = calculateGKG(netGKP);
      const { value: effectiveGKG, isEstimated: gkgIsEstimated } = resolveGKG(estimatedGKG, gkgInput);
      return {
        grossWeight,
        gacongWeight,
        afterGacongWeight: netGKP,
        sharePercent: 100,
        ownerPercent: 0,
        penggarapShareWeight: netGKP,
        ownerShareWeight: 0,
        gkpWeight: grossWeight,
        netGkp: netGKP,
        estimatedGKG,
        effectiveGKG,
        gkgIsEstimated,
      };
    }

    return calculateMaroHarvest({
      grossWeight,
      grainUnit,
      gacongType,
      gacongInput: gacongValue,
      sharePercent,
      manualGkgInput: gkgInput,
    });
  }, [isMaro, grossWeight, grainUnit, gacongType, gacongValue, sharePercent, gkgInput]);

  const zakatWajib = useMemo(() => isZakatWajib(calc.effectiveGKG), [calc.effectiveGKG]);
  const zakatKg = useMemo(() => calculateZakatKg(calc.effectiveGKG), [calc.effectiveGKG]);

  const sharePercentValid = !isMaro || isValidSharePercent(sharePercent);
  const gacongExceedsWeight = grossWeight > 0 && calc.afterGacongWeight <= 0;
  const isValid = grossWeight > 0 && calc.afterGacongWeight > 0 && sharePercentValid;

  const handleWeightChange = useCallback((text: string) => {
    const cleaned = cleanDecimalInput(text);
    if (cleaned !== null) setWeightInput(cleaned);
  }, []);

  const handleGacongInputChange = useCallback((text: string) => {
    const cleaned = cleanDecimalInput(text);
    if (cleaned !== null) setGacongInput(cleaned);
  }, []);

  const handleSharePercentChange = useCallback((text: string) => {
    const cleaned = cleanDecimalInput(text);
    if (cleaned !== null) setSharePercentInput(cleaned);
  }, []);

  const handleGkgChange = useCallback((text: string) => {
    const cleaned = cleanDecimalInput(text);
    if (cleaned !== null) setGkgInput(cleaned);
  }, []);

  const handleHarvestMethodChange = useCallback((method: HarvestMethod) => {
    setHarvestMethod(method);
    setGkgInput('');
    if (method === HARVEST_MARO && !sharePercentInput) {
      setSharePercentInput('50');
    }
  }, [sharePercentInput]);

  const handleGrainUnitChange = useCallback((unit: GrainUnit) => {
    setGrainUnit(unit);
    setGkgInput('');
  }, []);

  const handleGacongTypeChange = useCallback((type: GacongType) => {
    setGacongType(type);
    setGacongInput('');
  }, []);

  const handleResetGKG = useCallback(() => {
    setGkgInput('');
  }, []);

  const handleSubmit = useCallback(() => {
    if (!isValid) return;

    onSubmit({
      gkp_weight: calc.gkpWeight,
      gkg_weight: calc.effectiveGKG,
      gacong_type: gacongType,
      gacong_input: gacongValue,
      gacong_weight: calc.gacongWeight,
      net_gkp: calc.netGkp,
      harvest_method: harvestMethod,
      grain_unit: effectiveUnit,
      gross_weight: grossWeight,
      share_percent: calc.sharePercent,
      owner_share_weight: calc.ownerShareWeight,
      plot_id: selectedPlotId,
      date,
    });
    if (initial) return;

    setWeightInput('');
    setGacongInput('');
    setGkgInput('');
    setSelectedPlotId(null);
    setDate(toLocalDateString());
    if (isMaro) {
      setSharePercentInput('50');
    }
  }, [
    isValid,
    calc,
    gacongType,
    gacongValue,
    harvestMethod,
    effectiveUnit,
    grossWeight,
    selectedPlotId,
    date,
    initial,
    isMaro,
    onSubmit,
  ]);

  const showManualGkgField = !isMaro || grainUnit === GRAIN_GKP;

  return (
    <View style={styles.container}>
      <DateField label="Tanggal Panen" value={date} onChange={setDate} />

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Metode Panen</Text>
        <RadioGroup
          options={HARVEST_METHOD_OPTIONS}
          value={harvestMethod}
          onChange={handleHarvestMethodChange}
          styles={styles}
        />
      </View>

      {isMaro && (
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Jenis Berat Gabah</Text>
          <RadioGroup
            options={GRAIN_UNIT_OPTIONS}
            value={grainUnit}
            onChange={handleGrainUnitChange}
            styles={styles}
          />
        </View>
      )}

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>
          {isMaro
            ? `Total Berat Gabah (${unitLabel})`
            : 'Berat Gabah Kering Panen (GKP)'}
        </Text>
        <View style={[styles.inputWrapper, styles.unitWrapper]}>
          <TextInput
            style={[styles.input, styles.unitInput]}
            placeholder="0"
            placeholderTextColor={colors.textLight}
            value={weightInput}
            onChangeText={handleWeightChange}
            keyboardType="decimal-pad"
            maxLength={10}
            returnKeyType="done"
          />
          <View style={styles.unitSuffix}>
            <Text style={styles.unitSuffixText}>kg</Text>
          </View>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <View style={styles.labelRow}>
          <Text style={[styles.label, styles.labelInline]}>
            Biaya Gacong (Upah Panen)
          </Text>
          {isMaro && <Text style={styles.optionalBadge}>opsional</Text>}
        </View>
        <RadioGroup
          options={GACONG_TYPE_OPTIONS}
          value={gacongType}
          onChange={handleGacongTypeChange}
          styles={styles}
        />
        <View style={[styles.inputWrapper, styles.unitWrapper]}>
          {gacongType === GACONG_PEMBAGIAN && (
            <View style={styles.fractionPrefix}>
              <Text style={styles.fractionPrefixText}>1/</Text>
            </View>
          )}
          <TextInput
            style={[styles.input, styles.unitInput]}
            placeholder="0"
            placeholderTextColor={colors.textLight}
            value={gacongInput}
            onChangeText={handleGacongInputChange}
            keyboardType="decimal-pad"
            maxLength={10}
            returnKeyType="done"
          />
          {gacongType === GACONG_BERAT && (
            <View style={styles.unitSuffix}>
              <Text style={styles.unitSuffixText}>
                {isMaro ? `kg ${unitLabel}` : 'kg'}
              </Text>
            </View>
          )}
        </View>
        {gacongType === GACONG_PEMBAGIAN ? (
          <Text style={styles.gacongHint}>
            Contoh: isi 6 untuk biaya 1/6 dari hasil panen{isMaro ? ' (dipotong sebelum bagi hasil)' : ''}
          </Text>
        ) : isMaro ? (
          <Text style={styles.gacongHint}>
            Kosongkan jika tidak ada upah panen berupa gabah (dipotong sebelum bagi hasil)
          </Text>
        ) : null}
        {gacongExceedsWeight && (
          <Text style={styles.errorText}>Biaya gacong tidak boleh melebihi berat gabah</Text>
        )}
      </View>

      {isMaro && (
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Persentase Bagi Hasil (Porsi Penggarap)</Text>
          <View style={[styles.inputWrapper, styles.unitWrapper]}>
            <TextInput
              style={[styles.input, styles.unitInput]}
              placeholder="50"
              placeholderTextColor={colors.textLight}
              value={sharePercentInput}
              onChangeText={handleSharePercentChange}
              keyboardType="decimal-pad"
              maxLength={6}
              returnKeyType="done"
            />
            <View style={styles.unitSuffix}>
              <Text style={styles.unitSuffixText}>%</Text>
            </View>
          </View>
          {sharePercentValid ? (
            <Text style={styles.gacongHint}>
              Penggarap {formatKg(sharePercent)}% · Pemilik Lahan {formatKg(100 - sharePercent)}%
            </Text>
          ) : (
            <Text style={styles.errorText}>
              Masukkan persentase porsi penggarap antara 0,1% – 100%
            </Text>
          )}
        </View>
      )}

      {showManualGkgField && (
        <View style={styles.fieldGroup}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, styles.labelInline]}>
              {isMaro
                ? 'Berat GKG Porsi Penggarap'
                : 'Berat GKG (Gabah Kering Giling)'}
            </Text>
            {!calc.gkgIsEstimated && (
              <View style={styles.actualBadge}>
                <Text style={styles.actualBadgeText}>berat riil</Text>
              </View>
            )}
          </View>
          <View style={[styles.inputWrapper, styles.unitWrapper]}>
            <TextInput
              style={[styles.input, styles.unitInput]}
              placeholder="0"
              placeholderTextColor={colors.textLight}
              value={gkgInput}
              onChangeText={handleGkgChange}
              keyboardType="decimal-pad"
              maxLength={10}
              returnKeyType="done"
            />
            <View style={styles.unitSuffix}>
              <Text style={styles.unitSuffixText}>kg</Text>
            </View>
            {!calc.gkgIsEstimated && (
              <TouchableOpacity
                style={styles.resetGkgBtn}
                onPress={handleResetGKG}
                activeOpacity={0.7}
              >
                <Text style={styles.resetGkgBtnText}>↺</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.gkgHint}>
            Estimasi otomatis: {formatKg(calc.estimatedGKG)} kg
            {calc.gkgIsEstimated
              ? ' — isi berat asli jika berbeda dari timbangan'
              : ' — berat asli tersimpan'}
          </Text>
        </View>
      )}

      {grossWeight > 0 && (
        <View style={styles.summaryCard}>
          <View style={styles.summaryBody}>
            <View style={styles.summaryHeader}>
              <Text style={styles.summaryTitle}>
                {isMaro ? '🤝 Ringkasan Panen Maro' : '📊 Ringkasan Panen'}
              </Text>
            </View>

            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>
                {isMaro ? `Total Panen (${unitLabel})` : 'GKP Kotor'}
              </Text>
              <Text style={styles.summaryValue}>
                {formatKg(grossWeight)} kg
              </Text>
            </View>

            {calc.gacongWeight > 0 && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>
                  Gacong
                  {gacongType === GACONG_PEMBAGIAN
                    ? ` (1/${formatKg(gacongValue)})`
                    : ''}
                </Text>
                <Text style={styles.summaryValueNegative}>
                  − {formatKg(calc.gacongWeight)} kg
                </Text>
              </View>
            )}

            {isMaro && calc.gacongWeight > 0 && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Sisa Sebelum Bagi Hasil</Text>
                <Text style={styles.summaryValue}>
                  {formatKg(calc.afterGacongWeight)} kg {unitLabel}
                </Text>
              </View>
            )}

            {isMaro && sharePercentValid && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>
                  Porsi Pemilik ({formatKg(calc.ownerPercent)}%)
                </Text>
                <Text style={styles.summaryValueNegative}>
                  − {formatKg(calc.ownerShareWeight)} kg {unitLabel}
                </Text>
              </View>
            )}

            <View style={styles.summaryDivider} />

            {isMaro ? (
              <>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>
                    Porsi Penggarap ({formatKg(calc.sharePercent)}%)
                  </Text>
                  <Text style={styles.summaryValueBold}>
                    {formatKg(calc.penggarapShareWeight)} kg {unitLabel}
                  </Text>
                </View>

                {effectiveUnit === GRAIN_GKP && (
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>
                      {calc.gkgIsEstimated ? 'Estimasi GKG' : 'GKG (Berat Riil)'}
                    </Text>
                    <Text style={styles.summaryValueBold}>
                      {formatKg(calc.effectiveGKG)} kg
                      {calc.gkgIsEstimated && (
                        <Text style={styles.summaryFormula}> × 0.8</Text>
                      )}
                    </Text>
                  </View>
                )}
              </>
            ) : (
              <>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Hasil Bersih</Text>
                  <Text style={styles.summaryValueBold}>
                    {formatKg(calc.netGkp)} kg
                  </Text>
                </View>

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>
                    {calc.gkgIsEstimated ? 'Estimasi GKG' : 'GKG (Berat Riil)'}
                  </Text>
                  <Text style={styles.summaryValueBold}>
                    {formatKg(calc.effectiveGKG)} kg
                    {calc.gkgIsEstimated && (
                      <Text style={styles.summaryFormula}> × 0.8</Text>
                    )}
                  </Text>
                </View>
              </>
            )}
          </View>

          <View style={styles.summaryDivider} />
          <View style={styles.summaryBody}>
            {zakatWajib ? (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>☪️ Zakat (5%)</Text>
                <Text style={styles.summaryValueBold}>
                  {formatKg(zakatKg)} kg
                </Text>
              </View>
            ) : (
              <Text style={styles.nisabSummaryText}>
                ℹ️ Belum mencapai nisab ({getNisabGKG().toLocaleString('id-ID', { maximumFractionDigits: 0 })} kg). Sisa{' '}
                {formatKg(Math.max(getNisabGKG() - calc.effectiveGKG, 0))}{' '}
                kg lagi.
              </Text>
            )}
          </View>
        </View>
      )}

      <View style={styles.fieldGroup}>
        <PlotPicker plots={plots} selectedPlotId={selectedPlotId} onChange={setSelectedPlotId} />
      </View>

      <TouchableOpacity
        style={[styles.submitButton, !isValid && styles.submitButtonDisabled]}
        onPress={handleSubmit}
        disabled={!isValid}
        activeOpacity={0.8}
      >
        <Text style={styles.submitButtonText}>{initial ? '💾 Simpan Perubahan' : '🌾 Simpan Data Panen'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
  container: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  fieldGroup: {
    marginBottom: SPACING.lg,
  },
  label: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.text,
    marginBottom: SPACING.sm,
  },
  labelInline: {
    marginBottom: 0,
  },
  optionalBadge: {
    fontSize: fs.xs,
    color: colors.textLight,
    backgroundColor: colors.borderLight,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: BORDER_RADIUS.full,
  },
  inputWrapper: {
    backgroundColor: colors.surface,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    ...SHADOW.sm,
  },
  input: {
    fontSize: fs.lg,
    color: colors.text,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    minHeight: 56,
  },
  unitWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  unitInput: {
    flex: 1,
    fontWeight: FONT_WEIGHT.semibold,
  },
  unitSuffix: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderTopRightRadius: BORDER_RADIUS.md - 1,
    borderBottomRightRadius: BORDER_RADIUS.md - 1,
    alignSelf: 'stretch',
    minWidth: 48,
  },
  unitSuffixText: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.primaryDark,
  },
  radioRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  radioOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: colors.surface,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  radioOptionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  radioLabel: {
    fontSize: fs.sm,
    fontWeight: FONT_WEIGHT.medium,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  radioLabelActive: {
    color: colors.primaryDark,
    fontWeight: FONT_WEIGHT.bold,
  },
  fractionPrefix: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderTopLeftRadius: BORDER_RADIUS.md - 1,
    borderBottomLeftRadius: BORDER_RADIUS.md - 1,
    alignSelf: 'stretch',
    minWidth: 44,
  },
  fractionPrefixText: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.primaryDark,
  },
  gacongHint: {
    fontSize: fs.xs,
    color: colors.textLight,
    marginTop: SPACING.xs,
  },
  errorText: {
    fontSize: fs.xs,
    color: colors.danger,
    marginTop: SPACING.xs,
    fontWeight: FONT_WEIGHT.medium,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
    flexWrap: 'wrap',
  },
  actualBadge: {
    backgroundColor: colors.primaryLight,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  actualBadgeText: {
    fontSize: fs.xs,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.primaryDark,
  },
  resetGkgBtn: {
    backgroundColor: colors.secondaryLight,
    borderRadius: BORDER_RADIUS.sm,
    marginRight: SPACING.sm,
    width: 36,
    alignSelf: 'stretch',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.secondary,
  },
  resetGkgBtnText: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.amberDark,
  },
  gkgHint: {
    fontSize: fs.xs,
    color: colors.textLight,
    marginTop: SPACING.xs,
  },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: BORDER_RADIUS.lg,
    marginBottom: SPACING.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    overflow: 'hidden',
    ...SHADOW.md,
  },
  summaryBody: {
    padding: SPACING.md,
  },
  summaryHeader: {
    marginBottom: SPACING.sm,
  },
  summaryTitle: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.text,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.xs + 1,
  },
  summaryLabel: {
    fontSize: fs.sm,
    color: colors.textSecondary,
  },
  summaryValue: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.text,
  },
  summaryValueNegative: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.danger,
  },
  summaryValueBold: {
    fontSize: fs.md,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.primaryDark,
  },
  summaryFormula: {
    fontSize: fs.xs,
    color: colors.textLight,
    fontWeight: FONT_WEIGHT.medium,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: colors.borderLight,
  },
  nisabSummaryText: {
    fontSize: fs.sm,
    color: colors.info,
    lineHeight: 20,
  },
  submitButton: {
    backgroundColor: colors.primary,
    paddingVertical: SPACING.md + 4,
    borderRadius: BORDER_RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.md,
    ...SHADOW.md,
  },
  submitButtonDisabled: {
    backgroundColor: colors.primaryMuted,
    opacity: 0.6,
    ...SHADOW.sm,
  },
  submitButtonText: {
    fontSize: fs.lg,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.textInverse,
    letterSpacing: 0.3,
  },
});
