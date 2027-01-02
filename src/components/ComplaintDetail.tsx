/**
 * ComplaintDetail - dugaan masalah dari gejala, saran, dan tindak lanjut satu keluhan.
 * App hanya menduga; pengguna yang memilih masalah mana yang cocok.
 */
import React, { useState } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { SPACING, BORDER_RADIUS, FONT_WEIGHT, SHADOW, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../context/ThemeContext';
import type { Brand } from '../database/brandService';
import { plantingFor, RECHECK_DAYS, type Complaint } from '../database/complaintService';
import type { Planting } from '../database/plantingService';
import { daysBetween, formatDate } from '../utils/dateUtil';
import {
  BRAND_TARGETS,
  PADDY_PROBLEMS,
  findProblem,
  matchProblems,
  symptomLabel,
  type MatchLevel,
  type PaddyProblem,
} from '../utils/paddyProblems';
import { describePlantAge } from '../utils/plantingSchedule';

const LEVEL_TEXT: Record<MatchLevel, string> = {
  kuat: 'Banyak ciri cocok',
  mungkin: 'Sebagian ciri cocok',
  lemah: 'Sedikit ciri cocok',
};

export type FollowUp = 'semprot' | 'lain';

interface Props {
  complaint: Complaint;
  plotName?: string;
  plantings: Planting[];
  remindersOn: boolean;
  brands: Brand[];
  onAddBrand: (problemKey: string) => void;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onChoose: (problemKey: string | null) => void;
  onRecord: (kind: FollowUp, problem: PaddyProblem | undefined) => void;
  onRecheck: () => void;
  onFinish: (finished: boolean) => void;
}

export default function ComplaintDetail({
  complaint, plotName, plantings, remindersOn, brands, onAddBrand, onBack, onEdit, onDelete, onChoose, onRecord, onRecheck, onFinish,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const [showAll, setShowAll] = useState(false);

  const planting = plantingFor(plantings, complaint.plot_id, complaint.date);
  const age = planting ? daysBetween(planting.planting_date, complaint.date) : null;
  const matches = matchProblems(complaint.symptoms, age);
  const chosen = findProblem(complaint.problem_key);
  const finished = complaint.status === 'selesai';

  return (
    <View>
      <TouchableOpacity style={styles.back} onPress={onBack} accessibilityRole="button">
        <Text style={styles.link}>‹ Semua keluhan</Text>
      </TouchableOpacity>

      <View style={styles.card}>
        <Text style={styles.title}>{chosen?.name ?? 'Keluhan tanaman'}</Text>
        <Text style={styles.meta}>
          {[formatDate(complaint.date), plotName, planting?.variety, planting && describePlantAge(planting.planting_date, complaint.date)]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {complaint.photos.length > 0 && (
          <View style={styles.photoRow}>
            {complaint.photos.map((uri, i) => (
              <Image key={uri} source={{ uri }} style={styles.photo} accessibilityLabel={`Foto ${i + 1}`} />
            ))}
          </View>
        )}
        {complaint.symptoms.map((key) => (
          <Text key={key} style={styles.item}>• {symptomLabel(key)}</Text>
        ))}
        {complaint.note ? <Text style={styles.note}>{complaint.note}</Text> : null}
        <View style={styles.row}>
          <TouchableOpacity style={styles.smallButton} onPress={onEdit} accessibilityRole="button">
            <Text style={styles.link}>✏️ Ubah</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.smallButton} onPress={onDelete} accessibilityRole="button">
            <Text style={styles.danger}>🗑️ Hapus</Text>
          </TouchableOpacity>
        </View>
      </View>

      {chosen ? (
        <>
          <Advice problem={chosen} brands={brands} onAddBrand={onAddBrand} />
          {!finished && (
            <TouchableOpacity style={styles.back} onPress={() => onChoose(null)} accessibilityRole="button">
              <Text style={styles.link}>Bukan ini? Pilih dugaan lain</Text>
            </TouchableOpacity>
          )}
        </>
      ) : (
        <>
          <Text style={styles.heading}>Kemungkinan masalah</Text>
          <Text style={styles.hint}>
            {matches.length > 0
              ? 'Ini dugaan dari gejala yang Anda pilih, bukan kepastian. Cek cirinya di sawah, lalu pilih yang cocok.'
              : 'Belum bisa diduga dari gejala ini. Tambah gejala lewat Ubah, atau tunjukkan fotonya ke penyuluh.'}
          </Text>
          {matches.map((m) => (
            <View key={m.problem.key} style={styles.card}>
              <Text style={styles.kind}>{m.problem.kind} · {LEVEL_TEXT[m.level]}</Text>
              <Text style={styles.subtitle}>{m.problem.name}</Text>
              <Text style={styles.item}>Cocok dengan: {m.matched.map(symptomLabel).join('; ')}</Text>
              {m.unusualAge && (
                <Text style={styles.warning}>Jarang terjadi pada umur tanaman ini, jadi cek lebih teliti.</Text>
              )}
              <Text style={styles.section}>Cek di sawah</Text>
              <Text style={styles.item}>{m.problem.check}</Text>
              <TouchableOpacity
                style={styles.primary}
                onPress={() => onChoose(m.problem.key)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Pilih ${m.problem.name}`}
              >
                <Text style={styles.primaryText}>Ini yang cocok</Text>
              </TouchableOpacity>
            </View>
          ))}
          <TouchableOpacity style={styles.back} onPress={() => setShowAll(!showAll)} accessibilityRole="button">
            <Text style={styles.link}>{showAll ? 'Tutup daftar' : 'Sudah tahu masalahnya? Pilih dari daftar'}</Text>
          </TouchableOpacity>
          {showAll && (
            <View style={styles.card}>
              {PADDY_PROBLEMS.map((p) => (
                <TouchableOpacity key={p.key} style={styles.listItem} onPress={() => onChoose(p.key)} accessibilityRole="button">
                  <Text style={styles.listText}>{p.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          <Text style={styles.hint}>
            Kekurangan pupuk belum termasuk. Bila daun menguning merata tanpa hama, tanyakan ke penyuluh.
          </Text>
        </>
      )}

      <View style={styles.card}>
        <Text style={styles.subtitle}>Tindak lanjut</Text>
        {finished ? (
          <>
            <Text style={styles.item}>✅ Keluhan ini sudah selesai.</Text>
            <TouchableOpacity style={styles.secondary} onPress={() => onFinish(false)} accessibilityRole="button">
              <Text style={styles.link}>Buka lagi</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            {complaint.recheck_date && (
              <Text style={styles.item}>
                🔔 Cek ulang {formatDate(complaint.recheck_date)}
                {remindersOn ? ' pukul 07.00' : '. Pengingat mati, nyalakan di Pengaturan'}
              </Text>
            )}
            {chosen && (
              <>
                <TouchableOpacity style={styles.secondary} onPress={() => onRecord('lain', chosen)} accessibilityRole="button">
                  <Text style={styles.link}>✋ Catat tindakan tanpa obat</Text>
                </TouchableOpacity>
                {chosen.kind !== 'Gangguan tanah' && (
                  <TouchableOpacity style={styles.secondary} onPress={() => onRecord('semprot', chosen)} accessibilityRole="button">
                    <Text style={styles.link}>🧴 Catat penyemprotan</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.secondary} onPress={() => router.push('/expenses')} accessibilityRole="button">
                  <Text style={styles.link}>💰 Catat biaya di Pengeluaran</Text>
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity style={styles.secondary} onPress={onRecheck} accessibilityRole="button">
              <Text style={styles.link}>👀 Pantau, cek lagi {RECHECK_DAYS.watch} hari</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => onFinish(true)} accessibilityRole="button">
              <Text style={styles.link}>✅ Sudah membaik, selesai</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

interface AdviceProps {
  problem: PaddyProblem;
  brands: Brand[];
  onAddBrand: (problemKey: string) => void;
}

function Advice({ problem, brands, onAddBrand }: AdviceProps) {
  const styles = useThemedStyles(makeStyles);
  const ownBrands = brands.filter((b) => b.targets.includes(problem.key));
  return (
    <View style={styles.card}>
      <Text style={styles.section}>1. Pastikan dulu</Text>
      <Text style={styles.item}>{problem.check}</Text>

      <Text style={styles.section}>2. Lakukan tanpa obat</Text>
      {problem.withoutChemicals.map((step) => (
        <Text key={step} style={styles.item}>• {step}</Text>
      ))}

      <Text style={styles.section}>3. Kapan perlu obat</Text>
      <Text style={styles.item}>{problem.threshold}</Text>

      <Text style={styles.section}>{problem.kind === 'Gangguan tanah' ? '4. Pupuk seng' : '4. Bahan aktif'}</Text>
      {problem.activeIngredients.length > 0 && (
        <>
          <Text style={styles.item}>Pilih salah satu, bukan dicampur:</Text>
          <Text style={styles.actives}>{problem.activeIngredients.join(' · ')}</Text>
        </>
      )}
      {problem.chemicalNote && <Text style={styles.item}>{problem.chemicalNote}</Text>}
      {BRAND_TARGETS.includes(problem) && (
        <>
          <Text style={styles.section}>Merek saya</Text>
          {ownBrands.length === 0 && <Text style={styles.item}>Belum ada merek untuk masalah ini.</Text>}
          {ownBrands.map((b) => (
            <Text key={b.id} style={styles.item}>
              • <Text style={styles.brandName}>{b.name}</Text> ({b.active_ingredient}){b.note ? `. ${b.note}` : ''}
            </Text>
          ))}
          <TouchableOpacity style={styles.smallButton} onPress={() => onAddBrand(problem.key)} accessibilityRole="button">
            <Text style={styles.link}>+ Tambah merek dari label</Text>
          </TouchableOpacity>
        </>
      )}
      {(problem.activeIngredients.length > 0 || ownBrands.length > 0) && (
        <Text style={styles.warning}>
          Cocokkan nama bahan aktif di label. Pastikan label mencantumkan padi dan {problem.name.toLowerCase()}, lalu ikuti
          dosis dan jeda sebelum panen di label. Pakai masker dan sarung tangan.
        </Text>
      )}
    </View>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    back: { minHeight: 44, justifyContent: 'center' },
    link: { fontSize: fs.sm, fontWeight: FONT_WEIGHT.semibold, color: colors.primaryDark },
    danger: { fontSize: fs.sm, fontWeight: FONT_WEIGHT.semibold, color: colors.danger },
    card: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.md,
      marginBottom: SPACING.md,
      ...SHADOW.md,
    },
    title: { fontSize: fs.lg, fontWeight: FONT_WEIGHT.bold, color: colors.text },
    subtitle: { fontSize: fs.md, fontWeight: FONT_WEIGHT.bold, color: colors.text, marginBottom: SPACING.xs },
    heading: { fontSize: fs.md, fontWeight: FONT_WEIGHT.bold, color: colors.text, marginBottom: SPACING.xs },
    meta: { fontSize: fs.xs, color: colors.textSecondary, marginTop: 2, marginBottom: SPACING.sm },
    kind: { fontSize: fs.xs, fontWeight: FONT_WEIGHT.semibold, color: colors.primaryDark, marginBottom: 2 },
    hint: { fontSize: fs.xs, color: colors.textSecondary, lineHeight: 18, marginBottom: SPACING.sm },
    section: { fontSize: fs.sm, fontWeight: FONT_WEIGHT.bold, color: colors.text, marginTop: SPACING.sm, marginBottom: 2 },
    item: { fontSize: fs.sm, color: colors.text, lineHeight: 21, marginBottom: 2 },
    brandName: { fontWeight: FONT_WEIGHT.semibold },
    note: { fontSize: fs.sm, color: colors.textSecondary, lineHeight: 20, marginTop: SPACING.xs },
    actives: { fontSize: fs.md, fontWeight: FONT_WEIGHT.semibold, color: colors.primaryDark, lineHeight: 24, marginBottom: SPACING.xs },
    warning: {
      fontSize: fs.sm,
      color: colors.text,
      lineHeight: 20,
      backgroundColor: colors.warningLight,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm,
      marginTop: SPACING.sm,
      overflow: 'hidden',
    },
    photoRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.sm },
    photo: { flex: 1, height: 120, borderRadius: BORDER_RADIUS.md, backgroundColor: colors.borderLight },
    row: { flexDirection: 'row', gap: SPACING.lg },
    smallButton: { minHeight: 44, justifyContent: 'center' },
    primary: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.primary,
      marginTop: SPACING.sm,
    },
    primaryText: { fontSize: fs.md, fontWeight: FONT_WEIGHT.bold, color: colors.textInverse },
    secondary: {
      minHeight: 48,
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
      marginTop: SPACING.sm,
    },
    listItem: { minHeight: 44, justifyContent: 'center' },
    listText: { fontSize: fs.sm, color: colors.text },
  });
