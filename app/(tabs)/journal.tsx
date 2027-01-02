/**
 * Jurnal Kegiatan Tani - catat tanam/pupuk/semprot/panen dengan tanggal
 */
import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  SPACING,
  BORDER_RADIUS,
  FONT_WEIGHT,
  SHADOW,
  type ThemeColors,
} from '../../src/constants/theme';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';
import { useSeason } from '../../src/context/SeasonContext';
import { useSettings } from '../../src/context/SettingsContext';
import { useActivities, type ActivityType } from '../../src/hooks/useActivities';
import { usePlots } from '../../src/hooks/usePlots';
import { usePlantings } from '../../src/hooks/usePlantings';
import { useDiaryPhotos } from '../../src/hooks/useDiaryPhotos';
import { useComplaints } from '../../src/hooks/useComplaints';
import { ACTIVITY_TYPES, type FarmingActivity } from '../../src/database/activityService';
import {
  getPlantingDate,
  computeDaysSincePlanting,
  detectFarmingStage,
} from '../../src/database/diaryService';
import { RECHECK_DAYS } from '../../src/database/complaintService';
import type { Planting, PlantingInput } from '../../src/database/plantingService';
import { syncScheduledNotifications } from '../../src/services/notificationService';
import { PLANT_TASK, buildSchedule, type ScheduledTask } from '../../src/utils/plantingSchedule';
import EditSheet from '../../src/components/EditSheet';
import PlantingCard from '../../src/components/PlantingCard';
import PlantingForm from '../../src/components/PlantingForm';
import PlotPicker from '../../src/components/PlotPicker';
import DateField from '../../src/components/DateField';
import PhotoUploader from '../../src/components/PhotoUploader';
import PhotoTimeline from '../../src/components/PhotoTimeline';
import ComplaintTab from '../../src/components/ComplaintTab';
import FertilizerTab from '../../src/components/FertilizerTab';
import { addDays, formatDate, toLocalDateString } from '../../src/utils/dateUtil';

const MAIN_TABS = [
  { key: 'catat', icon: '📝', label: 'Kegiatan' },
  { key: 'jadwal', icon: '🌱', label: 'Jadwal' },
  { key: 'keluhan', icon: '🩺', label: 'Keluhan' },
  { key: 'foto', icon: '📷', label: 'Foto' },
] as const;

export default function JournalScreen() {
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { selectedSeason, seasons } = useSeason();
  const { activities, isLoading, addActivity, updateActivity, deleteActivity, refreshActivities } = useActivities();
  const { plots, refreshPlots } = usePlots();
  const { plantings, addPlanting, updatePlanting, setTaskSkipped, deletePlanting, refreshPlantings } = usePlantings();
  const { notificationsEnabled, farmReminderEnabled } = useSettings();
  const { photos, isLoading: photosLoading, addPhoto, deletePhoto, refreshPhotos } = useDiaryPhotos();
  const complaintData = useComplaints();
  const { refreshComplaints, updateComplaint } = complaintData;

  const [mainTab, setMainTab] = useState<(typeof MAIN_TABS)[number]['key']>('catat');
  const [filter, setFilter] = useState<ActivityType | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ActivityType>('Tanam');
  const [note, setNote] = useState('');
  const [selectedPlotId, setSelectedPlotId] = useState<number | null>(null);
  const [date, setDate] = useState(toLocalDateString());
  const [editingId, setEditingId] = useState<number | null>(null);
  /** Jadwal kalender tanam yang sedang dicatat lewat form kegiatan */
  const [recordingTask, setRecordingTask] = useState<{ plantingId: number; key: string } | null>(null);
  /** Keluhan yang tindakannya sedang dicatat lewat form kegiatan */
  const [recordingComplaint, setRecordingComplaint] = useState<number | null>(null);
  const [openComplaint, setOpenComplaint] = useState<number | null>(null);
  const [plantingSheet, setPlantingSheet] = useState<{ planting?: Planting } | null>(null);
  const [showFertilizer, setShowFertilizer] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const [expandedForm, setExpandedForm] = useState(false);

  const [pendingUri, setPendingUri] = useState<string | null>(null);
  const [pendingSize, setPendingSize] = useState<number | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoPlotId, setPhotoPlotId] = useState<number | null>(null);
  const [photoDate, setPhotoDate] = useState(toLocalDateString());
  const [savingPhoto, setSavingPhoto] = useState(false);

  useFocusEffect(
    useCallback(() => {
      refreshActivities();
      refreshPhotos();
      refreshPlots();
      refreshPlantings();
      refreshComplaints();
    }, [refreshActivities, refreshPhotos, refreshPlots, refreshPlantings, refreshComplaints])
  );

  /** Hitung ulang pengingat segera, tanpa menunggu app dibuka lagi. */
  const syncReminders = () => {
    syncScheduledNotifications(db).catch((error) => console.error('Error syncing notifications:', error));
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      Alert.alert('Kegiatan wajib diisi ✍️', 'Tuliskan nama kegiatan (mis. Tanam bibit di sawah utara).');
      return;
    }
    const input = {
      activityType: type,
      title: title.trim(),
      date,
      plotId: selectedPlotId,
      note: note.trim() || undefined,
    };
    const wasEditing = editingId !== null;
    try {
      if (editingId !== null) await updateActivity(editingId, input);
      else await addActivity({ ...input, task: recordingTask ?? undefined });
      await refreshPlantings();
      if (recordingComplaint !== null) {
        await updateComplaint(recordingComplaint, {
          status: 'ditangani',
          recheck_date: addDays(date, RECHECK_DAYS.afterTreatment),
        });
      }
      syncReminders();
    } catch (error) {
      console.error('Error saving activity:', error);
      Alert.alert('Error', 'Gagal menyimpan kegiatan.');
      return;
    }
    const origin = recordingTask ? 'jadwal' : recordingComplaint !== null ? 'keluhan' : null;
    closeForm();
    if (origin) {
      setMainTab(origin);
      return;
    }
    if (!wasEditing) Alert.alert('✅ Tercatat', 'Kegiatan berhasil dicatat di jurnal.');
  };

  const closeForm = () => {
    setEditingId(null);
    setRecordingTask(null);
    setRecordingComplaint(null);
    setTitle('');
    setNote('');
    setSelectedPlotId(null);
    setDate(toLocalDateString());
    setExpandedForm(false);
  };

  const scrollToTop = () => scrollRef.current?.scrollTo({ y: 0, animated: false });

  const handleRecordTask = (planting: Planting, task: ScheduledTask) => {
    setEditingId(null);
    setRecordingComplaint(null);
    setRecordingTask({ plantingId: planting.id, key: task.key });
    setType(task.type);
    setTitle(
      task.key === PLANT_TASK ? `Tanam ${planting.variety}` : task.type === 'Panen' ? 'Panen' : task.title
    );
    setNote('');
    setSelectedPlotId(planting.plot_id);
    setDate(toLocalDateString());
    setExpandedForm(true);
    setMainTab('catat');
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  /** Jadwal pupuk di kalender tanam untuk petak ini; yang belum dikerjakan didahulukan. */
  const findFertilizerTask = (plotId: number | null, key: string) => {
    const found = plantings
      .filter((p) => p.plot_id === plotId)
      .flatMap((planting) => {
        const task = buildSchedule(planting, activities, toLocalDateString()).find((t) => t.key === key);
        return task ? [{ planting, task }] : [];
      });
    return found.find(({ task }) => task.status !== 'done' && task.status !== 'skipped') ?? found[0];
  };

  const handleRecordFertilizer = (plotId: number | null, key: string, taskTitle: string, dose: string) => {
    const scheduled = findFertilizerTask(plotId, key);
    if (scheduled) {
      handleRecordTask(scheduled.planting, scheduled.task);
    } else {
      closeForm();
      setType('Pupuk');
      setTitle(taskTitle);
      setSelectedPlotId(plotId);
      setExpandedForm(true);
      setMainTab('catat');
      scrollToTop();
    }
    setNote(dose);
  };

  const handleSavePlanting = async (input: PlantingInput) => {
    try {
      if (plantingSheet?.planting) await updatePlanting(plantingSheet.planting, input);
      else await addPlanting(input);
      await refreshActivities();
      setPlantingSheet(null);
      syncReminders();
    } catch (error) {
      console.error('Error saving planting:', error);
      Alert.alert('Error', 'Gagal menyimpan jadwal tanam.');
    }
  };

  const handleSkipTask = async (planting: Planting, task: ScheduledTask, skipped: boolean) => {
    try {
      await setTaskSkipped(planting, task.key, skipped);
      syncReminders();
    } catch (error) {
      console.error('Error skipping task:', error);
      Alert.alert('Error', 'Gagal memperbarui jadwal.');
    }
  };

  const handleDeletePlanting = (planting: Planting) => {
    Alert.alert(
      'Hapus Jadwal 🗑️',
      `Hapus jadwal ${planting.variety}? Kegiatan yang sudah dicatat tetap ada di jurnal.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            try {
              await deletePlanting(planting.id);
              await refreshActivities();
              if (recordingTask?.plantingId === planting.id) closeForm();
              syncReminders();
            } catch (error) {
              console.error('Error deleting planting:', error);
              Alert.alert('Error', 'Gagal menghapus jadwal.');
            }
          },
        },
      ]
    );
  };

  const handleEdit = (a: FarmingActivity) => {
    setRecordingTask(null);
    setRecordingComplaint(null);
    setEditingId(a.id);
    setType(a.activity_type);
    setTitle(a.title);
    setNote(a.note ?? '');
    setSelectedPlotId(a.plot_id);
    setDate(a.date);
    setExpandedForm(true);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const handleDelete = (id: number, titleName: string) => {
    Alert.alert(
      'Hapus Kegiatan 🗑️',
      `Hapus "${titleName}" dari jurnal?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            await deleteActivity(id);
            if (editingId === id) closeForm();
            syncReminders();
          },
        },
      ]
    );
  };

  const handleSavePhoto = async () => {
    if (!pendingUri) {
      Alert.alert('Foto belum dipilih 📷', 'Ambil foto atau pilih dari galeri dulu.');
      return;
    }
    setSavingPhoto(true);
    try {
      // Foto lama dari galeri: simpan di tengah hari agar tanggalnya tidak bergeser zona waktu
      const takenAt =
        photoDate === toLocalDateString() ? new Date() : new Date(`${photoDate}T12:00:00`);
      const takenAtIso = takenAt.toISOString();
      const plantingDate = await getPlantingDate(db, selectedSeason, photoPlotId, photoDate);
      const days = plantingDate ? computeDaysSincePlanting(takenAtIso, plantingDate) : null;
      await addPhoto({
        imageUri: pendingUri,
        caption: photoCaption.trim() || undefined,
        plotId: photoPlotId,
        farmingStage: detectFarmingStage(days),
        daysSincePlanting: days,
        fileSize: pendingSize,
        takenAt: takenAtIso,
      });
      setPendingUri(null);
      setPendingSize(null);
      setPhotoCaption('');
      setPhotoPlotId(null);
      setPhotoDate(toLocalDateString());
      Alert.alert('✅ Tersimpan', 'Foto progress tanaman tersimpan di diary.');
    } catch (error) {
      console.error('Error saving diary photo:', error);
      Alert.alert('Error', 'Gagal menyimpan foto.');
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleDeletePhoto = (id: number) => {
    Alert.alert('Hapus Foto 🗑️', 'Hapus foto ini dari diary?', [
      { text: 'Batal', style: 'cancel' },
      { text: 'Hapus', style: 'destructive', onPress: async () => { await deletePhoto(id); } },
    ]);
  };

  const filtered = filter
    ? activities.filter((a) => a.activity_type === filter)
    : activities;

  const today = toLocalDateString();
  // Catatan Tanam terbaru yang belum punya jadwal jadi tanggal awal di form
  const unscheduledPlanting = activities.find((a) => a.activity_type === 'Tanam' && a.planting_id === null);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <LinearGradient
        colors={['#065F46', '#047857', '#0284C7']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.header}
      >
        <Text style={styles.headerEmoji}>📔</Text>
        <View>
          <Text style={styles.headerTitle}>Jurnal Kegiatan Tani</Text>
          <Text style={styles.headerSubtitle}>Tanam · Pupuk · Semprot · Panen</Text>
        </View>
      </LinearGradient>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Sub-tab */}
        <View style={styles.mainTabRow}>
          {MAIN_TABS.map((tab) => {
            const active = mainTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.mainTab, active && styles.mainTabActive]}
                onPress={() => setMainTab(tab.key)}
                activeOpacity={0.7}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={styles.mainTabIcon}>{tab.icon}</Text>
                <Text style={[styles.mainTabText, active && { color: colors.primaryDark }]} numberOfLines={1}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {mainTab === 'catat' ? (
        <>
        {/* Filter chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={styles.filterRow}
        >
          <TouchableOpacity
            style={[styles.filterChip, filter === null && styles.filterChipActive]}
            onPress={() => setFilter(null)}
            activeOpacity={0.7}
          >
            <Text style={[styles.filterChipText, filter === null && { color: colors.primaryDark }]}>
              Semua
            </Text>
          </TouchableOpacity>
          {ACTIVITY_TYPES.map((t) => (
            <TouchableOpacity
              key={t}
              style={[styles.filterChip, filter === t && styles.filterChipActive]}
              onPress={() => setFilter(filter === t ? null : t)}
              activeOpacity={0.7}
            >
              <Text style={[styles.filterChipText, filter === t && { color: colors.primaryDark }]}>
                {t}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Add form toggle */}
        <TouchableOpacity
          style={styles.addCard}
          onPress={() => (expandedForm ? closeForm() : setExpandedForm(true))}
          activeOpacity={0.7}
        >
          <Text style={styles.addCardText}>
            {editingId !== null ? '✕ Batal Edit' : recordingTask ? '✕ Batal Catat Jadwal' : recordingComplaint !== null ? '✕ Batal Catat Tindakan' : expandedForm ? '✕ Tutup Form' : '+ Catat Kegiatan Baru'}
          </Text>
        </TouchableOpacity>

        {expandedForm && (
          <View style={styles.formCard}>
            <DateField label="Tanggal" value={date} onChange={setDate} />

            <Text style={styles.formLabel}>Jenis Kegiatan</Text>
            <View style={styles.typeRow}>
              {ACTIVITY_TYPES.map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[
                    styles.typeChip,
                    type === t && { backgroundColor: colors.primaryLight, borderColor: colors.primary },
                  ]}
                  onPress={() => setType(t)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.typeChipText,
                      type === t && { color: colors.primaryDark },
                    ]}
                  >
                    {t}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.formLabel}>Kegiatan *</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder="e.g., Tanam bibit, Pemupukan urea, Penyemprotan hama"
              placeholderTextColor={colors.textLight}
              maxLength={80}
            />

            <PlotPicker plots={plots} selectedPlotId={selectedPlotId} onChange={setSelectedPlotId} />

            <Text style={styles.formLabel}>Catatan</Text>
            <TextInput
              style={[styles.input, styles.noteInput]}
              value={note}
              onChangeText={setNote}
              placeholder="Opsional — dosis, luas, kondisi lahan, dll."
              placeholderTextColor={colors.textLight}
              multiline
              maxLength={300}
            />

            <TouchableOpacity
              style={styles.submitButton}
              onPress={handleSubmit}
              activeOpacity={0.8}
            >
              <Text style={styles.submitButtonText}>{editingId !== null ? '💾 Simpan Perubahan' : '💾 Simpan Kegiatan'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* List */}
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Memuat jurnal...</Text>
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>Belum ada kegiatan tercatat.</Text>
            <Text style={styles.emptySubText}>
              {filter ? `Tidak ada kegiatan "${filter}".` : 'Tekan "+ Catat Kegiatan Baru" untuk memulai.'}
            </Text>
          </View>
        ) : (
          filtered.map((a) => {
            const plot = plots.find((p) => p.id === a.plot_id);
            const isToday = a.date === today;
            return (
              <View key={a.id} style={styles.activityCard}>
                <View style={styles.activityHeader}>
                  <View
                    style={[
                      styles.typeBadge,
                      { backgroundColor: colors.primaryLight },
                    ]}
                  >
                    <Text style={[styles.typeBadgeText, { color: colors.primaryDark }]}>
                      {a.activity_type}
                    </Text>
                  </View>
                  <View style={styles.activityActions}>
                    <TouchableOpacity
                      onPress={() => handleEdit(a)}
                      activeOpacity={0.7}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${a.title}`}
                    >
                      <Text style={styles.deleteText}>✏️</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleDelete(a.id, a.title)}
                      activeOpacity={0.7}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Hapus ${a.title}`}
                    >
                      <Text style={styles.deleteText}>🗑️</Text>
                    </TouchableOpacity>
                  </View>
                </View>
                <Text style={styles.activityTitle}>{a.title}</Text>
                <View style={styles.activityMeta}>
                  <Text style={styles.activityDate}>
                    {isToday ? 'Hari ini' : formatDate(a.date)}
                  </Text>
                  {plot ? <Text style={styles.activityPlot}>🌱 {plot.name}</Text> : null}
                </View>
                {a.note ? <Text style={styles.activityNote}>{a.note}</Text> : null}
              </View>
            );
          })
        )}
        </>
        ) : mainTab === 'jadwal' && showFertilizer ? (
          <FertilizerTab
            plots={plots}
            seasonAreaM2={seasons.find((s) => s.season_code === selectedSeason)?.land_size_m2 ?? 0}
            findTask={(plotId, key) => findFertilizerTask(plotId, key)?.task}
            onRecord={handleRecordFertilizer}
            onBack={() => {
              setShowFertilizer(false);
              scrollToTop();
            }}
          />
        ) : mainTab === 'jadwal' ? (
        <>
        <TouchableOpacity
          style={styles.fertilizerLink}
          onPress={() => {
            setShowFertilizer(true);
            scrollToTop();
          }}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <Text style={styles.addCardText}>🧮 Hitung anjuran pupuk</Text>
          <Text style={styles.addCardText}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.addCard} onPress={() => setPlantingSheet({})} activeOpacity={0.7}>
          <Text style={styles.addCardText}>+ Buat Jadwal Tanam</Text>
        </TouchableOpacity>

        {plantings.length > 0 && !(notificationsEnabled && farmReminderEnabled) && (
          <TouchableOpacity
            style={styles.reminderNotice}
            onPress={() => router.push('/settings')}
            activeOpacity={0.7}
            accessibilityRole="button"
          >
            <Text style={styles.reminderNoticeText}>
              🔕 Pengingat jadwal belum aktif. Nyalakan Pengingat Otomatis dan Pengingat Jadwal Tani di Pengaturan ›
            </Text>
          </TouchableOpacity>
        )}

        {plantings.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>Belum ada jadwal tanam.</Text>
            <Text style={styles.emptySubText}>
              Isi tanggal tanam dan varietas, lalu jadwal pupuk, penyiangan, cek hama, dan perkiraan panen muncul otomatis.
            </Text>
          </View>
        ) : (
          <>
            {plantings.map((p) => (
              <PlantingCard
                key={p.id}
                planting={p}
                plotName={plots.find((plot) => plot.id === p.plot_id)?.name}
                records={activities}
                today={today}
                onRecord={(task) => handleRecordTask(p, task)}
                onSkip={(task, skipped) => handleSkipTask(p, task, skipped)}
                onEdit={() => setPlantingSheet({ planting: p })}
                onDelete={() => handleDeletePlanting(p)}
              />
            ))}
            <Text style={styles.photoHint}>
              Jadwal ini perkiraan umum dari panduan padi sawah. Sesuaikan dengan kondisi tanaman dan saran penyuluh setempat.
            </Text>
          </>
        )}
        </>
        ) : mainTab === 'keluhan' ? (
          <ComplaintTab
            data={complaintData}
            plots={plots}
            plantings={plantings}
            remindersOn={notificationsEnabled}
            openId={openComplaint}
            onOpen={setOpenComplaint}
            onRecord={(complaint, kind, problem) => {
              closeForm();
              setRecordingComplaint(complaint.id);
              setType(kind === 'semprot' ? 'Semprot' : 'Lainnya');
              setTitle(`${kind === 'semprot' ? 'Semprot' : 'Kendalikan'} ${problem?.name ?? 'hama'}`);
              setSelectedPlotId(complaint.plot_id);
              setExpandedForm(true);
              setMainTab('catat');
              scrollToTop();
            }}
            onRemindersChanged={syncReminders}
            scrollToTop={scrollToTop}
          />
        ) : (
        <>
        {/* Photo Diary */}
        <View style={styles.formCard}>
          <Text style={styles.formLabel}>Dokumentasi Foto</Text>
          <Text style={styles.photoHint}>
            Foto progress tanaman dari tanam sampai panen. Fase terdeteksi otomatis dari tanggal tanam di jadwal atau jurnal.
          </Text>
          <PhotoUploader
            onPhotoSelected={(uri, size) => {
              setPendingUri(uri);
              setPendingSize(size);
            }}
          />
          {pendingUri ? (
            <View style={styles.photoPreviewWrap}>
              <Image source={{ uri: pendingUri }} style={styles.photoPreview} resizeMode="cover" />
              <TextInput
                style={[styles.input, styles.noteInput]}
                value={photoCaption}
                onChangeText={setPhotoCaption}
                placeholder="Caption — mis. Daun mulai lebat, malai keluar..."
                placeholderTextColor={colors.textLight}
                multiline
                maxLength={200}
              />
              <DateField label="Tanggal Foto" value={photoDate} onChange={setPhotoDate} />
              <PlotPicker plots={plots} selectedPlotId={photoPlotId} onChange={setPhotoPlotId} />
              <View style={styles.photoActionRow}>
                <TouchableOpacity
                  style={styles.photoCancelBtn}
                  onPress={() => {
                    setPendingUri(null);
                    setPendingSize(null);
                    setPhotoCaption('');
                    setPhotoPlotId(null);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={styles.photoCancelText}>Batal</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.photoSaveBtn}
                  onPress={handleSavePhoto}
                  disabled={savingPhoto}
                  activeOpacity={0.8}
                >
                  {savingPhoto ? (
                    <ActivityIndicator size="small" color={colors.textInverse} />
                  ) : (
                    <Text style={styles.submitButtonText}>💾 Simpan Foto</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>

        <Text style={styles.formLabel}>Timeline ({photos.length})</Text>
        {photosLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Memuat foto...</Text>
          </View>
        ) : (
          <View style={styles.timelineWrap}>
            <PhotoTimeline photos={photos} onDeletePhoto={handleDeletePhoto} />
          </View>
        )}
        </>
        )}
        <View style={{ height: SPACING.xl }} />
      </ScrollView>

      <EditSheet
        visible={plantingSheet !== null}
        title={plantingSheet?.planting ? '✏️ Edit Jadwal Tanam' : '🌱 Jadwal Tanam Baru'}
        onClose={() => setPlantingSheet(null)}
      >
        {plantingSheet && (
          <PlantingForm
            plots={plots}
            initial={plantingSheet.planting}
            defaultDate={unscheduledPlanting?.date}
            planted={activities.some(
              (a) => a.planting_id === plantingSheet.planting?.id && a.task_key === PLANT_TASK
            )}
            onSubmit={handleSavePlanting}
          />
        )}
      </EditSheet>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../../src/constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      backgroundColor: colors.primary,
      paddingTop: 56,
      paddingBottom: SPACING.lg,
      paddingHorizontal: SPACING.lg,
      borderBottomLeftRadius: BORDER_RADIUS.xl,
      borderBottomRightRadius: BORDER_RADIUS.xl,
      ...SHADOW.lg,
    },
    headerEmoji: {
      fontSize: 36,
    },
    headerTitle: {
      fontSize: fs.xxl,
      fontWeight: FONT_WEIGHT.bold,
      color: colors.textInverse,
    },
    headerSubtitle: {
      fontSize: fs.sm,
      color: colors.primaryMuted,
      marginTop: 2,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      padding: SPACING.md,
    },
    filterScroll: {
      marginBottom: SPACING.sm,
    },
    filterRow: {
      gap: SPACING.xs,
      paddingVertical: SPACING.xs,
    },
    filterChip: {
      paddingVertical: SPACING.xs + 2,
      paddingHorizontal: SPACING.sm + 4,
      borderRadius: BORDER_RADIUS.full,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    filterChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    filterChipText: {
      fontSize: fs.xs,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.textSecondary,
    },
    addCard: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm + 2,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.primary,
      borderStyle: 'dashed',
      marginBottom: SPACING.md,
    },
    fertilizerLink: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.md,
      marginBottom: SPACING.md,
    },
    addCardText: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.primaryDark,
    },
    formCard: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.md,
      marginBottom: SPACING.md,
      ...SHADOW.md,
    },
    formLabel: {
      fontSize: fs.xs + 1,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.textSecondary,
      marginBottom: SPACING.xs,
      marginTop: SPACING.sm,
    },
    typeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    typeChip: {
      paddingVertical: SPACING.xs,
      paddingHorizontal: SPACING.sm + 2,
      borderRadius: BORDER_RADIUS.full,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    typeChipText: {
      fontSize: fs.xs,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.textSecondary,
    },
    input: {
      backgroundColor: colors.background,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm + 2,
      fontSize: fs.md,
      color: colors.text,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    noteInput: {
      minHeight: 60,
      textAlignVertical: 'top',
    },
    submitButton: {
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: SPACING.md - 2,
      borderRadius: BORDER_RADIUS.md,
      marginTop: SPACING.md,
    },
    submitButtonText: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.bold,
      color: colors.textInverse,
    },
    loadingContainer: {
      paddingVertical: SPACING.xxl,
      alignItems: 'center',
      gap: SPACING.sm,
    },
    loadingText: {
      fontSize: fs.sm,
      color: colors.textSecondary,
    },
    emptyCard: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.lg,
      alignItems: 'center',
      ...SHADOW.sm,
    },
    emptyText: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.text,
    },
    emptySubText: {
      fontSize: fs.xs,
      color: colors.textLight,
      marginTop: SPACING.xs,
      textAlign: 'center',
    },
    activityCard: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.md,
      marginBottom: SPACING.sm,
      ...SHADOW.md,
    },
    activityActions: {
      flexDirection: 'row',
      gap: SPACING.md,
    },
    activityHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: SPACING.xs,
    },
    typeBadge: {
      paddingVertical: 2,
      paddingHorizontal: SPACING.sm,
      borderRadius: BORDER_RADIUS.full,
    },
    typeBadgeText: {
      fontSize: fs.xs,
      fontWeight: FONT_WEIGHT.bold,
    },
    deleteText: {
      fontSize: fs.sm,
    },
    activityTitle: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.text,
    },
    activityMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      marginTop: SPACING.xs,
    },
    activityDate: {
      fontSize: fs.xs,
      color: colors.textLight,
    },
    activityPlot: {
      fontSize: fs.xs,
      color: colors.primaryDark,
      fontWeight: FONT_WEIGHT.medium,
    },
    activityNote: {
      fontSize: fs.xs,
      color: colors.textSecondary,
      marginTop: SPACING.xs,
      lineHeight: 16,
    },
    mainTabRow: {
      flexDirection: 'row',
      gap: SPACING.xs,
      marginBottom: SPACING.sm,
    },
    mainTab: {
      flex: 1,
      paddingVertical: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
      alignItems: 'center',
    },
    mainTabActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    mainTabIcon: {
      fontSize: fs.md,
    },
    mainTabText: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.textSecondary,
    },
    reminderNotice: {
      padding: SPACING.md,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.warningLight,
      marginBottom: SPACING.md,
    },
    reminderNoticeText: {
      fontSize: fs.sm,
      color: colors.text,
      lineHeight: 20,
    },
    photoHint: {
      fontSize: fs.xs,
      color: colors.textLight,
      marginBottom: SPACING.sm,
      lineHeight: 18,
    },
    photoPreviewWrap: {
      marginTop: SPACING.sm,
      gap: SPACING.sm,
    },
    photoPreview: {
      width: '100%',
      height: 220,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.borderLight,
    },
    photoActionRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    photoCancelBtn: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: SPACING.sm + 2,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    photoCancelText: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.textSecondary,
    },
    photoSaveBtn: {
      flex: 2,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: SPACING.sm + 2,
      borderRadius: BORDER_RADIUS.md,
    },
    timelineWrap: {
      height: 520,
    },
  });
