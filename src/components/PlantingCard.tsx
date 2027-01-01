/**
 * PlantingCard - satu penanaman beserta jadwal pupuk, penyiangan, cek hama, dan panennya
 */
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import {
  SPACING,
  BORDER_RADIUS,
  FONT_WEIGHT,
  SHADOW,
  type ThemeColors,
} from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { Planting } from '../database/plantingService';
import {
  HARVEST_TASK,
  buildSchedule,
  describePlantAge,
  estimateHarvestDate,
  type RecordedTask,
  type ScheduledTask,
  type TaskStatus,
} from '../utils/plantingSchedule';
import { daysBetween, formatDate } from '../utils/dateUtil';

interface Props {
  planting: Planting;
  plotName?: string;
  records: RecordedTask[];
  today: string;
  onRecord: (task: ScheduledTask) => void;
  onSkip: (task: ScheduledTask, skipped: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}

const ICONS: Record<TaskStatus, string> = {
  done: '✅',
  skipped: '➖',
  late: '⚠️',
  due: '🔔',
  upcoming: '⚪',
};

function describeTask(task: ScheduledTask, today: string): string {
  const range =
    task.startDate === task.endDate
      ? formatDate(task.startDate)
      : `${formatDate(task.startDate)} – ${formatDate(task.endDate)}`;
  switch (task.status) {
    case 'done':
      return `Dikerjakan ${formatDate(task.doneDate!)}`;
    case 'skipped':
      return 'Dilewati';
    case 'late':
      return `Terlambat ${daysBetween(task.endDate, today)} hari · ${range}`;
    case 'due':
      return `Waktunya sekarang · ${range}`;
    default:
      return `${daysBetween(today, task.startDate)} hari lagi · ${range}`;
  }
}

export default function PlantingCard({
  planting,
  plotName,
  records,
  today,
  onRecord,
  onSkip,
  onEdit,
  onDelete,
}: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tasks = buildSchedule(planting, records, today);
  const harvested = tasks.find((t) => t.key === HARVEST_TASK)?.doneDate;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>{planting.variety}</Text>
          <Text style={styles.meta}>
            {plotName ?? 'Semua lahan'} · Tanam {formatDate(planting.planting_date)}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={onEdit}
          accessibilityRole="button"
          accessibilityLabel={`Edit jadwal ${planting.variety}`}
        >
          <Text>✏️</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={onDelete}
          accessibilityRole="button"
          accessibilityLabel={`Hapus jadwal ${planting.variety}`}
        >
          <Text>🗑️</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.summary}>
        <Text style={styles.summaryText}>
          {harvested
            ? `🌾 Sudah dipanen ${formatDate(harvested)}`
            : `🌱 ${describePlantAge(planting.planting_date, today)} · panen sekitar ${formatDate(estimateHarvestDate(planting))}`}
        </Text>
      </View>

      {tasks.map((task) => {
        const open = task.status === 'late' || task.status === 'due' || task.status === 'upcoming';
        const urgent = task.status === 'late' || task.status === 'due';
        return (
          <View key={task.key} style={styles.task}>
            <Text style={styles.taskIcon}>{ICONS[task.status]}</Text>
            <View style={styles.taskBody}>
              <Text style={[styles.taskTitle, !open && { color: colors.textSecondary }]}>{task.title}</Text>
              <Text
                style={[
                  styles.taskDate,
                  task.status === 'late' && { color: colors.danger },
                  task.status === 'due' && { color: colors.primaryDark, fontWeight: FONT_WEIGHT.bold },
                ]}
              >
                {describeTask(task, today)}
              </Text>
              {open && <Text style={styles.taskHint}>{task.hint}</Text>}
              {(open || (task.status === 'skipped' && !harvested)) && (
                <View style={styles.actions}>
                  {open && (
                    <TouchableOpacity
                      style={[styles.action, urgent && styles.actionPrimary]}
                      onPress={() => onRecord(task)}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`Catat ${task.title}`}
                    >
                      <Text style={[styles.actionText, urgent && { color: colors.textInverse }]}>Catat</Text>
                    </TouchableOpacity>
                  )}
                  {task.key !== HARVEST_TASK && task.key !== 'tanam' && (
                    <TouchableOpacity
                      style={styles.action}
                      onPress={() => onSkip(task, open)}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`${open ? 'Lewati' : 'Batal lewati'} ${task.title}`}
                    >
                      <Text style={styles.actionText}>{open ? 'Lewati' : 'Batal lewati'}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.md,
      marginBottom: SPACING.md,
      ...SHADOW.md,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    headerText: {
      flex: 1,
    },
    title: {
      fontSize: fs.lg,
      fontWeight: FONT_WEIGHT.bold,
      color: colors.text,
    },
    meta: {
      fontSize: fs.xs,
      color: colors.textSecondary,
      marginTop: 2,
    },
    iconBtn: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    summary: {
      marginVertical: SPACING.sm,
      padding: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.primaryLight,
    },
    summaryText: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.primaryDark,
    },
    task: {
      flexDirection: 'row',
      gap: SPACING.sm,
      paddingVertical: SPACING.sm,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    taskIcon: {
      fontSize: fs.md,
      width: 24,
    },
    taskBody: {
      flex: 1,
    },
    taskTitle: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.text,
    },
    taskDate: {
      fontSize: fs.xs,
      color: colors.textSecondary,
      marginTop: 2,
    },
    taskHint: {
      fontSize: fs.xs,
      color: colors.textSecondary,
      marginTop: 2,
    },
    actions: {
      flexDirection: 'row',
      gap: SPACING.sm,
      marginTop: SPACING.sm,
    },
    action: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.full,
      borderWidth: 1,
      borderColor: colors.border,
    },
    actionPrimary: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    actionText: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.textSecondary,
    },
  });
