/**
 * DateField - pilih tanggal dengan kalender yang terbuka di tempat.
 * Murni JS (tanpa modul native) dan tanpa Modal, jadi aman dipakai di dalam Modal lain.
 */
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import {
  SPACING,
  BORDER_RADIUS,
  FONT_WEIGHT,
  type ThemeColors,
} from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import {
  addDays,
  buildMonthGrid,
  formatDate,
  isValidDateString,
  toLocalDateString,
} from '../utils/dateUtil';

interface Props {
  label: string;
  /** YYYY-MM-DD, atau '' bila belum dipilih */
  value: string;
  onChange: (value: string) => void;
  /** Boleh dikosongkan, mis. jatuh tempo */
  optional?: boolean;
  /** Izinkan tanggal setelah hari ini; catatan kejadian tidak boleh di masa depan */
  allowFuture?: boolean;
}

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export default function DateField({ label, value, onChange, optional, allowFuture }: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ year: 0, month: 0 });

  const today = toLocalDateString();
  const yesterday = addDays(today, -1);

  const describe = (date: string) => {
    if (!isValidDateString(date)) return date || 'Pilih tanggal';
    if (date === today) return `Hari ini, ${formatDate(date)}`;
    if (date === yesterday) return `Kemarin, ${formatDate(date)}`;
    return formatDate(date);
  };

  const toggle = () => {
    if (!open) {
      const [year, month] = (isValidDateString(value) ? value : today).split('-').map(Number);
      setView({ year, month: month - 1 });
    }
    setOpen(!open);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(view.year, view.month + delta, 1);
    setView({ year: next.getFullYear(), month: next.getMonth() });
  };

  const select = (date: string) => {
    onChange(date);
    setOpen(false);
  };

  const nextMonthStart = toLocalDateString(new Date(view.year, view.month + 1, 1));
  const canGoNext = allowFuture || nextMonthStart <= today;

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {optional && <Text style={styles.optionalBadge}>opsional</Text>}
      </View>

      <TouchableOpacity
        style={[styles.field, open && { borderColor: colors.primary }]}
        onPress={toggle}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${describe(value)}`}
      >
        <Text style={[styles.fieldText, !value && { color: colors.textLight }]}>📅 {describe(value)}</Text>
        <Text style={styles.chevron}>{open ? '▲' : '▼'}</Text>
      </TouchableOpacity>

      {open && (
        <View style={styles.calendar}>
          <View style={styles.shortcutRow}>
            {!allowFuture && (
              <>
                <TouchableOpacity style={styles.shortcut} onPress={() => select(today)} activeOpacity={0.7}>
                  <Text style={styles.shortcutText}>Hari ini</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.shortcut} onPress={() => select(yesterday)} activeOpacity={0.7}>
                  <Text style={styles.shortcutText}>Kemarin</Text>
                </TouchableOpacity>
              </>
            )}
            {optional && value !== '' && (
              <TouchableOpacity style={styles.shortcut} onPress={() => select('')} activeOpacity={0.7}>
                <Text style={styles.shortcutText}>Kosongkan</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.monthRow}>
            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => shiftMonth(-1)}
              accessibilityRole="button"
              accessibilityLabel="Bulan sebelumnya"
            >
              <Text style={styles.navText}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.monthText}>{MONTHS[view.month]} {view.year}</Text>
            <TouchableOpacity
              style={[styles.navBtn, !canGoNext && styles.disabled]}
              onPress={() => shiftMonth(1)}
              disabled={!canGoNext}
              accessibilityRole="button"
              accessibilityLabel="Bulan berikutnya"
            >
              <Text style={styles.navText}>›</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.week}>
            {WEEKDAYS.map((d) => (
              <Text key={d} style={styles.weekday}>{d}</Text>
            ))}
          </View>

          {buildMonthGrid(view.year, view.month).map((week, i) => (
            <View key={i} style={styles.week}>
              {week.map((date, j) => {
                if (!date) return <View key={j} style={styles.day} />;
                const selected = date === value;
                const disabled = !allowFuture && date > today;
                return (
                  <TouchableOpacity
                    key={j}
                    style={[
                      styles.day,
                      date === today && styles.dayToday,
                      selected && styles.daySelected,
                      disabled && styles.disabled,
                    ]}
                    onPress={() => select(date)}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel={formatDate(date)}
                    accessibilityState={{ selected, disabled }}
                  >
                    <Text style={[styles.dayText, selected && styles.dayTextSelected]}>
                      {Number(date.slice(8))}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    container: {
      marginBottom: SPACING.md,
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: SPACING.sm,
    },
    label: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.text,
    },
    optionalBadge: {
      fontSize: fs.xs,
      color: colors.textLight,
      backgroundColor: colors.borderLight,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 2,
      borderRadius: BORDER_RADIUS.full,
    },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 48,
      paddingHorizontal: SPACING.md,
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    fieldText: {
      fontSize: fs.md,
      color: colors.text,
    },
    chevron: {
      fontSize: fs.xs,
      color: colors.textLight,
    },
    calendar: {
      marginTop: SPACING.sm,
      padding: SPACING.sm,
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.border,
    },
    shortcutRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    shortcut: {
      minHeight: 36,
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primaryLight,
    },
    shortcutText: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.primaryDark,
    },
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    navBtn: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navText: {
      fontSize: fs.xxl,
      color: colors.primary,
    },
    monthText: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.text,
    },
    week: {
      flexDirection: 'row',
    },
    weekday: {
      flex: 1,
      textAlign: 'center',
      fontSize: fs.xs,
      color: colors.textLight,
      paddingVertical: SPACING.xs,
    },
    day: {
      flex: 1,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: BORDER_RADIUS.sm,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    dayToday: {
      borderColor: colors.primary,
    },
    daySelected: {
      backgroundColor: colors.primary,
    },
    dayText: {
      fontSize: fs.sm,
      color: colors.text,
    },
    dayTextSelected: {
      color: colors.textInverse,
      fontWeight: FONT_WEIGHT.bold,
    },
    disabled: {
      opacity: 0.3,
    },
  });
