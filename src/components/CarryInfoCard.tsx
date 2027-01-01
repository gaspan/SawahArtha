/**
 * CarryInfoCard - gabah yang dibawa masuk/keluar musim ini dan pengaruhnya pada laba
 */
import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { SPACING, BORDER_RADIUS, FONT_WEIGHT, type ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../context/ThemeContext';
import { formatIDR } from '../utils/currency';
import type { SeasonCarry } from '../utils/seasonStock';

const kg = (n: number) => `${n.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg`;

export default function CarryInfoCard({ carry }: { carry: SeasonCarry }) {
  const styles = useThemedStyles(makeStyles);
  if (carry.openingGkg <= 0 && carry.carriedOutGkg <= 0) return null;

  return (
    <View style={styles.card}>
      {carry.openingGkg > 0 && (
        <>
          <Text style={styles.title}>
            🌾 {kg(carry.openingGkg)} gabah bawaan dari {carry.openingFrom}
          </Text>
          <Text style={styles.text}>
            Nilainya {formatIDR(carry.openingGkg * carry.openingPrice)} sudah masuk laba musim itu. Di musim ini yang
            dihitung hanya selisih harga jualnya.
          </Text>
        </>
      )}
      {carry.carriedOutGkg > 0 && (
        <>
          <Text style={styles.title}>
            📦 {kg(carry.carriedOutGkg)} gabah dibawa ke {carry.carriedTo}
          </Text>
          <Text style={styles.text}>
            Nilainya {formatIDR(carry.carriedOutValue)} tetap dihitung sebagai pendapatan musim ini. Catat penjualannya
            di {carry.carriedTo}.
          </Text>
        </>
      )}
    </View>
  );
}

const makeStyles = (colors: ThemeColors, fs: typeof import('../constants/theme').FONT_SIZE) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.infoLight,
      borderRadius: BORDER_RADIUS.lg,
      padding: SPACING.md,
      marginHorizontal: SPACING.md,
      marginBottom: SPACING.md,
      gap: SPACING.xs,
    },
    title: {
      fontSize: fs.sm,
      fontWeight: FONT_WEIGHT.bold,
      color: colors.text,
    },
    text: {
      fontSize: fs.xs,
      color: colors.textSecondary,
      lineHeight: 18,
    },
  });
