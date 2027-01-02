/**
 * ComplaintTab - sub-tab Keluhan di Jurnal: daftar, form, dan rincian keluhan.
 */
import React, { useState } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { SPACING, BORDER_RADIUS, FONT_WEIGHT, SHADOW, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../context/ThemeContext';
import { RECHECK_DAYS, type Complaint, type ComplaintInput, type ComplaintStatus } from '../database/complaintService';
import type { Planting } from '../database/plantingService';
import type { Plot } from '../database/plotService';
import { useBrands } from '../hooks/useBrands';
import type { useComplaints } from '../hooks/useComplaints';
import { addDays, formatDate, toLocalDateString } from '../utils/dateUtil';
import { findProblem, type PaddyProblem } from '../utils/paddyProblems';
import BrandTab from './BrandTab';
import ComplaintDetail, { type FollowUp } from './ComplaintDetail';
import ComplaintForm from './ComplaintForm';

const STATUS_TEXT: Record<ComplaintStatus, string> = {
  baru: '🆕 Baru',
  ditangani: '🧑‍🌾 Ditangani',
  selesai: '✅ Selesai',
};

interface Props {
  data: ReturnType<typeof useComplaints>;
  plots: Plot[];
  plantings: Planting[];
  remindersOn: boolean;
  /** Keluhan yang sedang dibuka; disimpan di layar Jurnal supaya kembali ke sini setelah mencatat. */
  openId: number | null;
  onOpen: (id: number | null) => void;
  onRecord: (complaint: Complaint, kind: FollowUp, problem: PaddyProblem | undefined) => void;
  onRemindersChanged: () => void;
  scrollToTop: () => void;
}

export default function ComplaintTab({
  data, plots, plantings, remindersOn, openId, onOpen, onRecord, onRemindersChanged, scrollToTop,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { complaints, saveComplaint, updateComplaint, deleteComplaint } = data;
  const [form, setForm] = useState<{ complaint?: Complaint } | null>(null);
  const brandData = useBrands();
  const [brandView, setBrandView] = useState<{ target?: string } | null>(null);
  const open = complaints.find((c) => c.id === openId);
  const plotName = (c: Complaint) => plots.find((p) => p.id === c.plot_id)?.name;

  const show = (next: { form?: { complaint?: Complaint }; id?: number | null }) => {
    setForm(next.form ?? null);
    if (next.id !== undefined) onOpen(next.id);
    scrollToTop();
  };

  const change = async (id: number, changes: Parameters<typeof updateComplaint>[1]) => {
    try {
      await updateComplaint(id, changes);
      onRemindersChanged();
    } catch (error) {
      console.error('Error updating complaint:', error);
      Alert.alert('Error', 'Gagal memperbarui keluhan.');
    }
  };

  const handleSubmit = async (input: ComplaintInput) => {
    try {
      const id = await saveComplaint(input, form?.complaint);
      onRemindersChanged();
      show({ id });
    } catch (error) {
      console.error('Error saving complaint:', error);
      Alert.alert('Error', 'Gagal menyimpan keluhan.');
    }
  };

  const handleDelete = (complaint: Complaint) => {
    Alert.alert('Hapus Keluhan 🗑️', 'Hapus keluhan ini beserta fotonya? Kegiatan yang sudah dicatat tetap ada di jurnal.', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteComplaint(complaint);
            onRemindersChanged();
            show({ id: null });
          } catch (error) {
            console.error('Error deleting complaint:', error);
            Alert.alert('Error', 'Gagal menghapus keluhan.');
          }
        },
      },
    ]);
  };

  const showBrands = (next: { target?: string } | null) => {
    setBrandView(next);
    scrollToTop();
  };

  if (brandView) {
    return (
      <BrandTab
        data={brandData}
        presetTarget={brandView.target}
        onBack={() => showBrands(null)}
        scrollToTop={scrollToTop}
      />
    );
  }

  if (form) {
    return (
      <ComplaintForm
        plots={plots}
        plantings={plantings}
        initial={form.complaint}
        onSubmit={handleSubmit}
        onCancel={() => show({})}
      />
    );
  }

  if (open) {
    return (
      <ComplaintDetail
        key={open.id}
        complaint={open}
        plotName={plotName(open)}
        plantings={plantings}
        remindersOn={remindersOn}
        brands={brandData.brands}
        onAddBrand={(target) => showBrands({ target })}
        onBack={() => show({ id: null })}
        onEdit={() => show({ form: { complaint: open } })}
        onDelete={() => handleDelete(open)}
        onChoose={(problem_key) => {
          change(open.id, { problem_key });
          scrollToTop();
        }}
        onRecord={(kind, problem) => onRecord(open, kind, problem)}
        onRecheck={() => change(open.id, { recheck_date: addDays(toLocalDateString(), RECHECK_DAYS.watch) })}
        onFinish={(finished) => change(open.id, { status: finished ? 'selesai' : 'ditangani', recheck_date: null })}
      />
    );
  }

  return (
    <View>
      <TouchableOpacity style={styles.add} onPress={() => show({ form: {} })} activeOpacity={0.7} accessibilityRole="button">
        <Text style={styles.addText}>+ Buat Keluhan</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.brands} onPress={() => showBrands({})} activeOpacity={0.7} accessibilityRole="button">
        <Text style={styles.addText}>🧴 Merek saya ({brandData.brands.length})</Text>
        <Text style={styles.meta}>›</Text>
      </TouchableOpacity>
      {complaints.length === 0 && (
        <View style={styles.empty}>
          <Text style={styles.name}>Belum ada keluhan.</Text>
          <Text style={styles.emptyText}>
            Ada tanaman yang sakit atau diserang hama? Foto dan pilih gejalanya, lalu app menampilkan kemungkinan masalah
            dan sarannya. Bisa dipakai tanpa internet.
          </Text>
        </View>
      )}
      {complaints.map((c) => (
        <TouchableOpacity
          key={c.id}
          style={styles.card}
          onPress={() => show({ id: c.id })}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          {c.photos[0] && <Image source={{ uri: c.photos[0] }} style={styles.thumb} />}
          <View style={styles.cardText}>
            <Text style={styles.status}>{STATUS_TEXT[c.status]}</Text>
            <Text style={styles.name}>{findProblem(c.problem_key)?.name ?? 'Belum dipastikan'}</Text>
            <Text style={styles.meta}>{[formatDate(c.date), plotName(c)].filter(Boolean).join(' · ')}</Text>
            {c.recheck_date && c.status !== 'selesai' && (
              <Text style={styles.meta}>🔔 Cek ulang {formatDate(c.recheck_date)}</Text>
            )}
          </View>
          <Text style={styles.meta}>›</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    add: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.primary,
      marginBottom: SPACING.md,
    },
    brands: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.md,
      marginBottom: SPACING.md,
    },
    addText: { fontSize: fs.sm, fontWeight: FONT_WEIGHT.semibold, color: colors.primaryDark },
    empty: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.lg,
      alignItems: 'center',
      ...SHADOW.sm,
    },
    emptyText: { fontSize: fs.sm, color: colors.textSecondary, textAlign: 'center', lineHeight: 20, marginTop: SPACING.xs },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.md,
      marginBottom: SPACING.sm,
      ...SHADOW.md,
    },
    cardText: { flex: 1 },
    thumb: { width: 64, height: 64, borderRadius: BORDER_RADIUS.md, backgroundColor: colors.borderLight },
    status: { fontSize: fs.xs, fontWeight: FONT_WEIGHT.semibold, color: colors.primaryDark },
    name: { fontSize: fs.md, fontWeight: FONT_WEIGHT.semibold, color: colors.text },
    meta: { fontSize: fs.xs, color: colors.textSecondary, marginTop: 2 },
  });
