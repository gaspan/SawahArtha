/**
 * BrandTab - "Merek saya": merek obat yang dicatat pengguna dari label kemasan.
 */
import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { SPACING, BORDER_RADIUS, FONT_WEIGHT, SHADOW, type ThemeColors } from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { Brand, BrandInput } from '../database/brandService';
import type { useBrands } from '../hooks/useBrands';
import { BRAND_TARGETS, findBlockedIngredient, findProblem } from '../utils/paddyProblems';

interface Props {
  data: ReturnType<typeof useBrands>;
  /** Dibuka dari saran satu masalah: langsung ke form dengan sasaran ini tercentang. */
  presetTarget?: string;
  onBack: () => void;
  scrollToTop: () => void;
}

export default function BrandTab({ data, presetTarget, onBack, scrollToTop }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { brands, saveBrand, deleteBrand } = data;
  const [form, setForm] = useState<{ brand?: Brand } | null>(presetTarget ? {} : null);

  const show = (next: { brand?: Brand } | null) => {
    setForm(next);
    scrollToTop();
  };
  const closeForm = () => (presetTarget ? onBack() : show(null));

  const handleSubmit = async (input: BrandInput) => {
    try {
      await saveBrand(input, form?.brand?.id);
      closeForm();
    } catch (error) {
      console.error('Error saving brand:', error);
      Alert.alert('Error', 'Gagal menyimpan merek.');
    }
  };

  const handleDelete = (brand: Brand) => {
    Alert.alert('Hapus Merek 🗑️', `Hapus "${brand.name}" dari daftar merek Anda?`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteBrand(brand.id);
          } catch (error) {
            console.error('Error deleting brand:', error);
            Alert.alert('Error', 'Gagal menghapus merek.');
          }
        },
      },
    ]);
  };

  if (form) {
    return <BrandForm initial={form.brand} presetTarget={presetTarget} onSubmit={handleSubmit} onCancel={closeForm} />;
  }

  return (
    <View>
      <TouchableOpacity style={styles.back} onPress={onBack} accessibilityRole="button">
        <Text style={styles.link}>‹ Semua keluhan</Text>
      </TouchableOpacity>
      <Text style={styles.hint}>
        Daftar ini Anda isi sendiri dari label kemasan dan tersimpan di HP ini. Berkas backup juga memuatnya.
      </Text>
      <TouchableOpacity style={styles.add} onPress={() => show({})} activeOpacity={0.7} accessibilityRole="button">
        <Text style={styles.link}>+ Tambah Merek</Text>
      </TouchableOpacity>
      {brands.length === 0 && <Text style={styles.empty}>Belum ada merek.</Text>}
      {brands.map((brand) => (
        <View key={brand.id} style={styles.card}>
          <Text style={styles.name}>{brand.name}</Text>
          <Text style={styles.active}>{brand.active_ingredient}</Text>
          <Text style={styles.item}>
            Untuk: {brand.targets.map((key) => findProblem(key)?.name ?? key).join('; ')}
          </Text>
          {brand.registration_no && <Text style={styles.meta}>No. pendaftaran {brand.registration_no}</Text>}
          {brand.note && <Text style={styles.meta}>{brand.note}</Text>}
          <View style={styles.row}>
            <TouchableOpacity
              style={styles.smallButton}
              onPress={() => show({ brand })}
              accessibilityRole="button"
              accessibilityLabel={`Ubah ${brand.name}`}
            >
              <Text style={styles.link}>✏️ Ubah</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.smallButton}
              onPress={() => handleDelete(brand)}
              accessibilityRole="button"
              accessibilityLabel={`Hapus ${brand.name}`}
            >
              <Text style={styles.danger}>🗑️ Hapus</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </View>
  );
}

interface FormProps {
  initial?: Brand;
  presetTarget?: string;
  onSubmit: (input: BrandInput) => Promise<void>;
  onCancel: () => void;
}

function BrandForm({ initial, presetTarget, onSubmit, onCancel }: FormProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [name, setName] = useState(initial?.name ?? '');
  const [ingredient, setIngredient] = useState(initial?.active_ingredient ?? '');
  const [targets, setTargets] = useState<string[]>(initial?.targets ?? (presetTarget ? [presetTarget] : []));
  const [registrationNo, setRegistrationNo] = useState(initial?.registration_no ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [saving, setSaving] = useState(false);

  const toggle = (key: string) =>
    setTargets((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));

  const handleSubmit = async () => {
    if (!name.trim() || !ingredient.trim()) {
      Alert.alert('Belum lengkap 🧴', 'Isi nama merek dan bahan aktifnya.');
      return;
    }
    const blocked = findBlockedIngredient(ingredient);
    if (blocked) {
      Alert.alert(
        'Tidak bisa disimpan ⛔',
        `App ini tidak menyarankan ${blocked} untuk padi, karena dilarang atau terlalu berisiko. Tanyakan ke penyuluh.`
      );
      return;
    }
    if (targets.length === 0) {
      Alert.alert('Sasaran belum dipilih 🧴', 'Centang sasaran yang tertulis di label untuk tanaman padi. Bila padi tidak ada di label, jangan dipakai di sawah.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        activeIngredient: ingredient.trim(),
        targets,
        registrationNo: registrationNo.trim() || null,
        note: note.trim() || null,
      });
    } finally {
      setSaving(false);
    }
  };

  const field = (label: string, value: string, onChangeText: (text: string) => void, placeholder: string, maxLength = 80) => (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textLight}
        maxLength={maxLength}
        accessibilityLabel={label}
      />
    </>
  );

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{initial ? '✏️ Ubah Merek' : '🧴 Merek Baru'}</Text>
      <Text style={styles.hint}>Salin dari label kemasan, jangan dari ingatan.</Text>
      {field('Nama merek', name, setName, 'Nama dan kode, mis. 400 SL')}
      {field('Bahan aktif', ingredient, setIngredient, 'Nama dan kadarnya', 120)}

      <Text style={styles.label}>Sasaran di label</Text>
      <Text style={styles.hint}>Centang hanya yang tertulis di label untuk tanaman padi.</Text>
      {BRAND_TARGETS.map((problem) => {
        const active = targets.includes(problem.key);
        return (
          <TouchableOpacity
            key={problem.key}
            style={[styles.option, active && styles.optionActive]}
            onPress={() => toggle(problem.key)}
            activeOpacity={0.7}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: active }}
          >
            <Text style={[styles.optionText, active && styles.optionTextActive]}>
              {active ? '☑' : '☐'}  {problem.name}
            </Text>
          </TouchableOpacity>
        );
      })}

      {field('Nomor pendaftaran', registrationNo, setRegistrationNo, 'Opsional, diawali RI.', 40)}
      {field('Catatan', note, setNote, 'Opsional, mis. dosis di label, kedaluwarsa', 300)}

      <View style={styles.actions}>
        <TouchableOpacity style={styles.cancel} onPress={onCancel} activeOpacity={0.7} accessibilityRole="button">
          <Text style={styles.cancelText}>Batal</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.submit}
          onPress={handleSubmit}
          disabled={saving}
          activeOpacity={0.8}
          accessibilityRole="button"
        >
          <Text style={styles.submitText}>Simpan Merek</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    back: { minHeight: 44, justifyContent: 'center' },
    link: { fontSize: fs.sm, fontWeight: FONT_WEIGHT.semibold, color: colors.primaryDark },
    danger: { fontSize: fs.sm, fontWeight: FONT_WEIGHT.semibold, color: colors.danger },
    hint: { fontSize: fs.xs, color: colors.textSecondary, lineHeight: 18, marginBottom: SPACING.sm },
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
    empty: { fontSize: fs.sm, color: colors.textSecondary, textAlign: 'center', marginVertical: SPACING.md },
    card: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.md,
      marginBottom: SPACING.md,
      ...SHADOW.md,
    },
    title: { fontSize: fs.lg, fontWeight: FONT_WEIGHT.bold, color: colors.text },
    name: { fontSize: fs.md, fontWeight: FONT_WEIGHT.bold, color: colors.text },
    active: { fontSize: fs.sm, fontWeight: FONT_WEIGHT.semibold, color: colors.primaryDark, marginBottom: 2 },
    item: { fontSize: fs.sm, color: colors.text, lineHeight: 21 },
    meta: { fontSize: fs.xs, color: colors.textSecondary, lineHeight: 18, marginTop: 2 },
    row: { flexDirection: 'row', gap: SPACING.lg },
    smallButton: { minHeight: 44, justifyContent: 'center' },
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
    option: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
      marginBottom: SPACING.xs,
    },
    optionActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
    optionText: { fontSize: fs.sm, color: colors.text, lineHeight: 20 },
    optionTextActive: { color: colors.primaryDark, fontWeight: FONT_WEIGHT.semibold },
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
