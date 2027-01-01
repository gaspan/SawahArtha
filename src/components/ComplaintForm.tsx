/**
 * ComplaintForm - foto, petak, dan gejala dari satu keluhan tanaman.
 */
import React, { useState } from 'react';
import { View, Text, TextInput, Image, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { SPACING, BORDER_RADIUS, FONT_WEIGHT, SHADOW, type ThemeColors } from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { plantingFor, type Complaint, type ComplaintInput } from '../database/complaintService';
import type { Planting } from '../database/plantingService';
import type { Plot } from '../database/plotService';
import { discardPhotos } from '../hooks/useComplaints';
import { toLocalDateString } from '../utils/dateUtil';
import { SYMPTOM_GROUPS } from '../utils/paddyProblems';
import { describePlantAge } from '../utils/plantingSchedule';
import DateField from './DateField';
import PhotoUploader from './PhotoUploader';
import PlotPicker from './PlotPicker';

const MAX_PHOTOS = 3;

interface Props {
  plots: Plot[];
  plantings: Planting[];
  initial?: Complaint;
  onSubmit: (input: ComplaintInput) => Promise<void>;
  onCancel: () => void;
}

export default function ComplaintForm({ plots, plantings, initial, onSubmit, onCancel }: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [photos, setPhotos] = useState<string[]>(initial?.photos ?? []);
  const [date, setDate] = useState(initial?.date ?? toLocalDateString());
  const [plotId, setPlotId] = useState<number | null>(initial?.plot_id ?? null);
  const [symptoms, setSymptoms] = useState<string[]>(initial?.symptoms ?? []);
  const [note, setNote] = useState(initial?.note ?? '');
  const [saving, setSaving] = useState(false);

  const planting = plantingFor(plantings, plotId, date);
  const isNew = (uri: string) => !initial?.photos.includes(uri);

  const toggle = (key: string) =>
    setSymptoms((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));

  const removePhoto = (uri: string) => {
    setPhotos((list) => list.filter((p) => p !== uri));
    if (isNew(uri)) discardPhotos([uri]);
  };

  const handleCancel = () => {
    discardPhotos(photos.filter(isNew));
    onCancel();
  };

  const handleSubmit = async () => {
    if (symptoms.length === 0 && photos.length === 0) {
      Alert.alert('Keluhan masih kosong 🩺', 'Pilih gejala yang terlihat, atau lampirkan foto.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ plotId, date, symptoms, note: note.trim() || null, photos });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{initial ? '✏️ Ubah Keluhan' : '🩺 Keluhan Baru'}</Text>

      <Text style={styles.label}>Foto ({photos.length}/{MAX_PHOTOS})</Text>
      <Text style={styles.hint}>Foto bagian yang sakit dari dekat, pangkal batang, dan hamparan sawah.</Text>
      {photos.length > 0 && (
        <View style={styles.photoRow}>
          {photos.map((uri, i) => (
            <View key={uri}>
              <Image source={{ uri }} style={styles.photo} accessibilityLabel={`Foto ${i + 1}`} />
              <TouchableOpacity
                style={styles.photoRemove}
                onPress={() => removePhoto(uri)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Hapus foto ${i + 1}`}
              >
                <Text style={styles.photoRemoveText}>✕</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}
      {photos.length < MAX_PHOTOS && (
        <PhotoUploader folder="complaint_photos/" onPhotoSelected={(uri) => setPhotos((list) => [...list, uri])} />
      )}

      <View style={styles.gap} />
      <DateField label="Tanggal" value={date} onChange={setDate} />
      <PlotPicker plots={plots} selectedPlotId={plotId} onChange={setPlotId} />
      <Text style={styles.hint}>
        {planting
          ? `🌱 ${planting.variety} · ${describePlantAge(planting.planting_date, date)}`
          : 'Umur tanaman belum diketahui. Isi jadwal tanam supaya dugaan lebih tepat.'}
      </Text>

      <Text style={styles.label}>Gejala yang terlihat</Text>
      <Text style={styles.hint}>Pilih hanya yang benar-benar Anda lihat. Boleh lebih dari satu.</Text>
      {SYMPTOM_GROUPS.map((group) => (
        <View key={group.title}>
          <Text style={styles.groupTitle}>{group.title}</Text>
          {group.items.map((item) => {
            const active = symptoms.includes(item.key);
            return (
              <TouchableOpacity
                key={item.key}
                style={[styles.option, active && styles.optionActive]}
                onPress={() => toggle(item.key)}
                activeOpacity={0.7}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active }}
              >
                <Text style={[styles.optionText, active && styles.optionTextActive]}>
                  {active ? '☑' : '☐'}  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ))}

      <Text style={styles.label}>Catatan</Text>
      <TextInput
        style={styles.input}
        value={note}
        onChangeText={setNote}
        placeholder="Opsional, mis. sejak kapan dan seberapa luas"
        placeholderTextColor={colors.textLight}
        multiline
        maxLength={300}
      />

      <View style={styles.actions}>
        <TouchableOpacity style={styles.cancel} onPress={handleCancel} activeOpacity={0.7} accessibilityRole="button">
          <Text style={styles.cancelText}>Batal</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.submit}
          onPress={handleSubmit}
          disabled={saving}
          activeOpacity={0.8}
          accessibilityRole="button"
        >
          <Text style={styles.submitText}>Simpan & Lihat Dugaan</Text>
        </TouchableOpacity>
      </View>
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
    title: { fontSize: fs.lg, fontWeight: FONT_WEIGHT.bold, color: colors.text },
    label: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.text,
      marginTop: SPACING.md,
      marginBottom: SPACING.xs,
    },
    hint: { fontSize: fs.xs, color: colors.textSecondary, lineHeight: 18, marginBottom: SPACING.sm },
    gap: { height: SPACING.md },
    photoRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.sm },
    photo: { width: 88, height: 88, borderRadius: BORDER_RADIUS.md, backgroundColor: colors.borderLight },
    photoRemove: {
      position: 'absolute',
      top: 4,
      right: 4,
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
    },
    photoRemoveText: { color: '#FFFFFF', fontSize: 12, fontWeight: FONT_WEIGHT.bold },
    groupTitle: {
      fontSize: fs.xs,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.textSecondary,
      marginTop: SPACING.sm,
      marginBottom: SPACING.xs,
    },
    option: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
      marginBottom: SPACING.xs,
    },
    optionActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
    optionText: { fontSize: fs.sm, color: colors.text, lineHeight: 20 },
    optionTextActive: { color: colors.primaryDark, fontWeight: FONT_WEIGHT.semibold },
    input: {
      minHeight: 60,
      textAlignVertical: 'top',
      backgroundColor: colors.background,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
      padding: SPACING.md,
      fontSize: fs.md,
      color: colors.text,
    },
    actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
    cancel: {
      flex: 1,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    cancelText: { fontSize: fs.sm, fontWeight: FONT_WEIGHT.semibold, color: colors.textSecondary },
    submit: {
      flex: 2,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.primary,
    },
    submitText: { fontSize: fs.md, fontWeight: FONT_WEIGHT.bold, color: colors.textInverse },
  });
