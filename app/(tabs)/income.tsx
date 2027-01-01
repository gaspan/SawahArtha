import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { useIncome } from '../../src/hooks/useIncome';
import { useSales } from '../../src/hooks/useSales';
import { formatIDR } from '../../src/utils/currency';
import { getZakatSummary, resolveRefPrice, resolveValuationPrice } from '../../src/utils/zakat';
import { SPACING, BORDER_RADIUS, FONT_WEIGHT, SHADOW, type ThemeColors } from '../../src/constants/theme';
import { useTheme, useThemedStyles } from '../../src/context/ThemeContext';

import IncomeForm from '../../src/components/IncomeForm';
import IncomeList from '../../src/components/IncomeList';
import StockCard from '../../src/components/StockCard';
import SalesForm from '../../src/components/SalesForm';
import SalesList from '../../src/components/SalesList';
import ZakatSection from '../../src/components/ZakatSection';
import { computeSeasonStock, getSeasonCarry } from '../../src/utils/seasonStock';
import { useSeason } from '../../src/context/SeasonContext';
import EditSheet from '../../src/components/EditSheet';
import type { Income, IncomeUpdate } from '../../src/database/incomeService';
import type { Sale, SaleUpdate } from '../../src/database/salesService';
import MarkPaidModal from '../../src/components/MarkPaidModal';

type SubTab = 'panen' | 'jual';

export default function IncomeScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { selectedSeason, seasons } = useSeason();
  const {
    incomeRecords,
    totalGKG,
    totalGKP,
    totalGacongWeight,
    isLoading: incomeLoading,
    addIncome,
    updateIncome,
    deleteIncome,
    updateIncomeGKG,
    refreshIncome,
  } = useIncome();

  const {
    sales,
    totalRevenue,
    totalGKGSold,
    avgPricePerKg,
    unpaidRevenue,
    isLoading: salesLoading,
    addSale,
    updateSale,
    deleteSale,
    markPaid,
    refreshSales,
  } = useSales();

  const [subTab, setSubTab] = useState<SubTab>('panen');
  const [editingIncome, setEditingIncome] = useState<Income | null>(null);
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [markingPaidId, setMarkingPaidId] = useState<number | null>(null);
  const isLoading = incomeLoading || salesLoading;

  const refPrice = resolveRefPrice(
    seasons.find((s) => s.season_code === selectedSeason)?.ref_price_per_kg,
    avgPricePerKg,
  );
  const valuationPrice = resolveValuationPrice(avgPricePerKg, refPrice);
  const zakatSummary = getZakatSummary(totalGKG, valuationPrice);
  const carry = getSeasonCarry(seasons, selectedSeason);
  const { unsoldGkg: stockRemaining, revenueEstimate } = computeSeasonStock({
    harvestedGkg: totalGKG,
    soldGkg: totalGKGSold,
    salesRevenue: totalRevenue,
    refPrice,
    carry,
  });
  const netRevenue = revenueEstimate - zakatSummary.zakatRp;
  // Bagian stok keluar yang harus ditutup oleh panen musim ini
  const neededFromHarvest = Math.max(0, totalGKGSold + carry.carriedOutGkg - carry.openingGkg);
  const gacongValueRp = totalGacongWeight * valuationPrice;

  useFocusEffect(
    useCallback(() => {
      refreshIncome();
      refreshSales();
    }, [refreshIncome, refreshSales]),
  );

  const handleAddIncome = async (data: IncomeUpdate) => {
    try {
      await addIncome(data);
      Alert.alert('Berhasil ✅', 'Data panen berhasil disimpan!');
    } catch (error) {
      Alert.alert('Error', 'Gagal menyimpan data panen.');
    }
  };

  const handleAddSale = async (data: SaleUpdate) => {
    try {
      await addSale(data);
      Alert.alert('Berhasil ✅', 'Data penjualan berhasil disimpan!');
    } catch (error) {
      Alert.alert('Error', 'Gagal menyimpan data penjualan.');
    }
  };

  const handleUpdateIncome = async (data: IncomeUpdate) => {
    if (!editingIncome) return;
    const { id, gkg_weight: oldGKG } = editingIncome;
    const save = async () => {
      try {
        await updateIncome(id, data);
        setEditingIncome(null);
      } catch (error) {
        Alert.alert('Error', 'Gagal memperbarui data panen.');
      }
    };
    const newTotal = totalGKG - oldGKG + data.gkg_weight;
    if (data.gkg_weight < oldGKG && newTotal < neededFromHarvest) {
      Alert.alert(
        'Perhatian',
        `Total GKG menjadi ${newTotal.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg, lebih kecil dari yang sudah terjual atau dibawa ke musim lain (${neededFromHarvest.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg). Tetap simpan?`,
        [
          { text: 'Batal', style: 'cancel' },
          { text: 'Simpan', onPress: save },
        ],
      );
      return;
    }
    await save();
  };

  const handleUpdateSale = async (data: SaleUpdate) => {
    if (!editingSale) return;
    try {
      await updateSale(editingSale.id, data);
      setEditingSale(null);
    } catch (error) {
      Alert.alert('Error', 'Gagal memperbarui penjualan.');
    }
  };

  const handleDeleteSale = (id: number) => {
    deleteSale(id);
  };

  const handleMarkPaid = async (id: number, paymentDate: string) => {
    try {
      await markPaid(id, paymentDate);
    } catch (error) {
      Alert.alert('Error', 'Gagal menandai lunas.');
    }
  };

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
        <Text style={styles.headerEmoji}>🌾</Text>
        <View>
          <Text style={styles.headerTitle}>Penghasilan</Text>
          <Text style={styles.headerSubtitle}>Data panen & penjualan gabah</Text>
        </View>
      </LinearGradient>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.totalBanner}>
          <Text style={styles.totalLabel}>Estimasi Total Pendapatan</Text>
          <Text style={styles.totalValue}>{formatIDR(netRevenue)}</Text>
          <Text style={styles.totalSubtext}>
            {totalGKG.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg GKG panen ∕ {totalGKGSold.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg terjual
          </Text>
          {zakatSummary.zakatRp > 0 && (
            <Text style={styles.totalSubtext}>sudah dikurangi zakat {formatIDR(zakatSummary.zakatRp)}</Text>
          )}
        </View>

        {unpaidRevenue > 0 && (
          <View style={styles.unpaidSummary}>
            <Text style={styles.unpaidLabel}>Piutang Belum Dibayar</Text>
            <Text style={styles.unpaidValue}>{formatIDR(unpaidRevenue)}</Text>
            <Text style={styles.unpaidHint}>
              {sales.filter((s) => !s.is_paid).length} transaksi
            </Text>
          </View>
        )}

        <StockCard totalGKG={totalGKG} totalGKPSold={totalGKGSold} remaining={stockRemaining} carry={carry} />

        <View style={styles.subTabRow}>
          <TouchableOpacity
            style={[styles.subTab, subTab === 'panen' && styles.subTabActive]}
            onPress={() => setSubTab('panen')}
            activeOpacity={0.7}
          >
            <Text style={[styles.subTabText, subTab === 'panen' && styles.subTabTextActive]}>
              🌾 Panen ({incomeRecords.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.subTab, subTab === 'jual' && styles.subTabActive]}
            onPress={() => setSubTab('jual')}
            activeOpacity={0.7}
          >
            <Text style={[styles.subTabText, subTab === 'jual' && styles.subTabTextActive]}>
              💰 Jual ({sales.length})
            </Text>
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Memuat data...</Text>
          </View>
        ) : subTab === 'panen' ? (
          <>
            <IncomeForm onSubmit={handleAddIncome} />
            <ZakatSection totalGKG={totalGKG} avgPricePerKg={valuationPrice} />
            <View style={styles.listSection}>
              <Text style={styles.sectionTitle}>Riwayat Panen ({incomeRecords.length})</Text>
              <IncomeList
                records={incomeRecords}
                totalGKGSold={neededFromHarvest}
                onDelete={deleteIncome}
                onUpdateGKG={updateIncomeGKG}
                onEdit={setEditingIncome}
              />
            </View>
          </>
        ) : (
          <>
            <SalesForm stockRemaining={stockRemaining} onSubmit={handleAddSale} />
            <ZakatSection totalGKG={totalGKG} avgPricePerKg={valuationPrice} />
            <View style={styles.listSection}>
              <Text style={styles.sectionTitle}>Riwayat Penjualan ({sales.length})</Text>
              <SalesList
                sales={sales}
                onEdit={setEditingSale}
                onDelete={handleDeleteSale}
                onMarkPaid={(id) => setMarkingPaidId(id)}
              />
            </View>
          </>
        )}

        <View style={{ height: SPACING.xl }} />
      </ScrollView>

      <EditSheet visible={editingIncome !== null} title="✏️ Edit Panen" onClose={() => setEditingIncome(null)}>
        {editingIncome && (
          <IncomeForm key={editingIncome.id} initial={editingIncome} onSubmit={handleUpdateIncome} />
        )}
      </EditSheet>

      <EditSheet visible={editingSale !== null} title="✏️ Edit Penjualan" onClose={() => setEditingSale(null)}>
        {editingSale && (
          <SalesForm
            key={editingSale.id}
            initial={editingSale}
            stockRemaining={
              computeSeasonStock({
                harvestedGkg: totalGKG,
                soldGkg: totalGKGSold - editingSale.gkg_sold,
                salesRevenue: 0,
                refPrice: 0,
                carry,
              }).unsoldGkg
            }
            onSubmit={handleUpdateSale}
          />
        )}
      </EditSheet>

      <MarkPaidModal
        visible={markingPaidId !== null}
        recordId={markingPaidId}
        onConfirm={handleMarkPaid}
        onClose={() => setMarkingPaidId(null)}
      />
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
    backgroundColor: colors.primary,
    paddingTop: 56,
    paddingBottom: SPACING.lg,
    paddingHorizontal: SPACING.lg,
    borderBottomLeftRadius: BORDER_RADIUS.xl,
    borderBottomRightRadius: BORDER_RADIUS.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    ...SHADOW.lg,
  },
  headerEmoji: {
    fontSize: 32,
  },
  headerTitle: {
    fontSize: fs.xl,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.textInverse,
  },
  headerSubtitle: {
    fontSize: fs.sm,
    color: colors.primaryMuted,
    marginTop: 2,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.md,
    paddingTop: SPACING.sm,
  },
  totalBanner: {
    backgroundColor: colors.primaryLight,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.lg,
    alignItems: 'center',
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: 'rgba(5, 150, 105, 0.2)',
  },
  totalLabel: {
    fontSize: fs.sm,
    color: colors.primary,
    fontWeight: FONT_WEIGHT.medium,
    marginBottom: SPACING.xs,
  },
  totalValue: {
    fontSize: fs.xxl,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.primaryDark,
  },
  totalSubtext: {
    fontSize: fs.xs,
    color: colors.secondary,
    fontWeight: FONT_WEIGHT.medium,
    marginTop: SPACING.xs,
  },
  unpaidSummary: {
    backgroundColor: colors.warningLight,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.md + 4,
    alignItems: 'center',
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  unpaidLabel: {
    fontSize: fs.xs,
    fontWeight: FONT_WEIGHT.semibold,
    color: colors.warning,
    marginBottom: SPACING.xs,
  },
  unpaidValue: {
    fontSize: fs.xl,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.warning,
  },
  unpaidHint: {
    fontSize: fs.xs,
    color: colors.textSecondary,
    marginTop: SPACING.xs,
  },
  subTabRow: {
    flexDirection: 'row',
    backgroundColor: colors.borderLight,
    borderRadius: BORDER_RADIUS.md,
    padding: 3,
    marginBottom: SPACING.md,
  },
  subTab: {
    flex: 1,
    paddingVertical: SPACING.sm + 2,
    borderRadius: BORDER_RADIUS.sm + 2,
    alignItems: 'center',
  },
  subTabActive: {
    backgroundColor: colors.surface,
    ...SHADOW.sm,
  },
  subTabText: {
    fontSize: fs.sm,
    fontWeight: FONT_WEIGHT.medium,
    color: colors.textSecondary,
  },
  subTabTextActive: {
    color: colors.primary,
    fontWeight: FONT_WEIGHT.bold,
  },
  listSection: {
    marginTop: SPACING.lg,
  },
  sectionTitle: {
    fontSize: fs.lg,
    fontWeight: FONT_WEIGHT.bold,
    color: colors.text,
    marginBottom: SPACING.md,
  },
  loadingContainer: {
    paddingVertical: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  loadingText: {
    fontSize: fs.sm,
    color: colors.textSecondary,
    fontWeight: FONT_WEIGHT.medium,
  },
});
