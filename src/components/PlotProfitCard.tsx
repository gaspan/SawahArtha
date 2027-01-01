/**
 * PlotProfitCard - biaya, hasil, dan laba tiap petak; ketuk petak untuk rinciannya
 */
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import {
  SPACING,
  BORDER_RADIUS,
  FONT_WEIGHT,
  SHADOW,
  type ThemeColors,
} from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { formatIDR } from '../utils/currency';
import type { PlotProfit, PlotProfitReport } from '../utils/plotProfit';

interface Props {
  report: PlotProfitReport;
  /** Luas lahan musim, untuk memberi tahu bila petak belum mencakup semuanya */
  landSizeM2: number;
}

const num = (n: number, digits = 1) => n.toLocaleString('id-ID', { maximumFractionDigits: digits });
const rp = (n: number) => (n < 0 ? `−${formatIDR(Math.abs(Math.round(n)))}` : formatIDR(Math.round(n)));

export default function PlotProfitCard({ report, landSizeM2 }: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [openId, setOpenId] = useState<number | 'opening' | null>(null);

  if (report.plots.length === 0) return null;

  const harvested = (p: PlotProfit) => p.gkg > 0 || p.revenue > 0;
  // Yang sudah panen dulu, dari laba per m² terbesar, supaya petak beda luas bisa dibandingkan
  const sorted = [...report.plots].sort(
    (a, b) => Number(harvested(b)) - Number(harvested(a)) || b.profitPerM2 - a.profitPerM2
  );
  const plotArea = report.plots.reduce((s, p) => s + p.areaM2, 0);
  const hasShared = report.shared.cost > 0 || report.shared.gkg > 0 || report.shared.revenue > 0;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>📊 Laba per Petak</Text>

      {sorted.map((p) => {
        const open = openId === p.id;
        const isHarvested = harvested(p);
        return (
          <View key={p.id} style={styles.plot}>
            <TouchableOpacity
              style={styles.plotHeader}
              onPress={() => setOpenId(open ? null : p.id)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Rincian laba ${p.name}`}
              accessibilityState={{ expanded: open }}
            >
              <View style={styles.plotInfo}>
                <Text style={styles.plotName} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.plotMeta}>
                  {isHarvested
                    ? `${num(p.gkg)} kg GKG${p.areaM2 > 0 ? ` · ${num(p.tonPerHa)} ton/ha` : ''}`
                    : 'Belum panen'}
                </Text>
              </View>
              <View style={styles.plotValue}>
                <Text
                  style={[
                    styles.profit,
                    { color: !isHarvested ? colors.text : p.profit >= 0 ? colors.success : colors.danger },
                  ]}
                >
                  {rp(isHarvested ? p.profit : p.totalCost)}
                </Text>
                <Text style={styles.plotMeta}>
                  {!isHarvested ? 'biaya sejauh ini' : p.profit >= 0 ? 'laba' : 'rugi'}
                </Text>
              </View>
              <Text style={styles.chevron}>{open ? '▲' : '▼'}</Text>
            </TouchableOpacity>

            {open && (
              <View style={styles.details}>
                <Detail styles={styles} label="Gabah terjual" value={rp(p.soldRevenue)} />
                <Detail styles={styles} label="Gabah belum terjual (taksiran)" value={rp(p.unsoldValue)} />
                <Detail styles={styles} label="Biaya petak ini" value={rp(-p.directCost)} />
                <Detail styles={styles} label="Bagian biaya bersama" value={rp(-p.sharedCost)} />
                <Detail styles={styles} label="Zakat" value={rp(-p.zakatRp)} />
                <Detail styles={styles} label={p.profit >= 0 ? 'Laba' : isHarvested ? 'Rugi' : 'Saldo'} value={rp(p.profit)} bold />
                {p.gkg > 0 && <Detail styles={styles} label="Biaya per kg GKG" value={rp(p.costPerKg)} />}
                {isHarvested && p.areaM2 > 0 && (
                  <Detail styles={styles} label="Laba per m²" value={rp(p.profitPerM2)} />
                )}
              </View>
            )}
          </View>
        );
      })}

      {report.opening && (
        <View style={styles.plot}>
          <TouchableOpacity
            style={styles.plotHeader}
            onPress={() => setOpenId(openId === 'opening' ? null : 'opening')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Rincian laba gabah bawaan"
            accessibilityState={{ expanded: openId === 'opening' }}
          >
            <View style={styles.plotInfo}>
              <Text style={styles.plotName}>Gabah bawaan</Text>
              <Text style={styles.plotMeta}>{num(report.opening.gkg)} kg GKG dari musim lalu</Text>
            </View>
            <View style={styles.plotValue}>
              <Text
                style={[styles.profit, { color: report.opening.profit >= 0 ? colors.success : colors.danger }]}
              >
                {rp(report.opening.profit)}
              </Text>
              <Text style={styles.plotMeta}>selisih harga</Text>
            </View>
            <Text style={styles.chevron}>{openId === 'opening' ? '▲' : '▼'}</Text>
          </TouchableOpacity>
          {openId === 'opening' && (
            <View style={styles.details}>
              <Detail styles={styles} label="Gabah terjual" value={rp(report.opening.soldRevenue)} />
              <Detail styles={styles} label="Gabah belum terjual (taksiran)" value={rp(report.opening.unsoldValue)} />
              <Detail styles={styles} label="Nilai saat dibawa" value={rp(-report.opening.cost)} />
              <Detail styles={styles} label="Selisih" value={rp(report.opening.profit)} bold />
            </View>
          )}
        </View>
      )}

      {hasShared && (
        <Text style={styles.note}>
          Catatan tanpa petak ikut dibagi: biaya dan panen menurut luas, penjualan menurut sisa gabah tiap petak.
          Pilih petak saat mencatat supaya hasilnya lebih tepat.
        </Text>
      )}
      {report.missingArea && (
        <Text style={styles.warning}>⚠️ Ada petak yang luasnya belum diisi, jadi pembagian biayanya belum tepat.</Text>
      )}
      {!report.missingArea && plotArea < landSizeM2 * 0.99 && (
        <Text style={styles.warning}>
          ⚠️ Luas semua petak {num(plotArea, 0)} m², padahal lahan musim ini {num(landSizeM2, 0)} m². Biaya bersama
          seluruhnya dibebankan ke petak yang ada.
        </Text>
      )}
    </View>
  );
}

function Detail({
  styles,
  label,
  value,
  bold,
}: {
  styles: ReturnType<typeof makeStyles>;
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <View style={[styles.detailRow, bold && styles.detailTotal]}>
      <Text style={[styles.detailLabel, bold && styles.detailBold]}>{label}</Text>
      <Text style={[styles.detailValue, bold && styles.detailBold]}>{value}</Text>
    </View>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.xl,
      padding: SPACING.md + 4,
      marginHorizontal: SPACING.md,
      marginBottom: SPACING.md,
      ...SHADOW.md,
    },
    title: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.bold,
      color: colors.text,
      marginBottom: SPACING.sm,
    },
    plot: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    plotHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      minHeight: 56,
      paddingVertical: SPACING.sm,
    },
    plotInfo: {
      flex: 1,
    },
    plotName: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.semibold,
      color: colors.text,
    },
    plotMeta: {
      fontSize: fs.xs,
      color: colors.textSecondary,
      marginTop: 2,
    },
    plotValue: {
      alignItems: 'flex-end',
    },
    profit: {
      fontSize: fs.md,
      fontWeight: FONT_WEIGHT.bold,
    },
    chevron: {
      fontSize: fs.xs,
      color: colors.textLight,
    },
    details: {
      backgroundColor: colors.background,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm + 2,
      marginBottom: SPACING.sm,
    },
    detailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    detailTotal: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      marginTop: SPACING.xs,
    },
    detailLabel: {
      flex: 1,
      fontSize: fs.sm,
      color: colors.textSecondary,
    },
    detailValue: {
      fontSize: fs.sm,
      color: colors.text,
    },
    detailBold: {
      fontWeight: FONT_WEIGHT.bold,
      color: colors.text,
    },
    note: {
      fontSize: fs.xs,
      color: colors.textSecondary,
      lineHeight: 18,
      marginTop: SPACING.sm,
    },
    warning: {
      fontSize: fs.xs,
      color: colors.text,
      lineHeight: 18,
      marginTop: SPACING.sm,
      padding: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.warningLight,
    },
  });
