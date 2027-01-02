import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  getBrands,
  saveBrand as saveBrandDB,
  deleteBrand as deleteBrandDB,
  type Brand,
  type BrandInput,
} from '../database/brandService';

export function useBrands() {
  const db = useSQLiteContext();
  const [brands, setBrands] = useState<Brand[]>([]);

  const refreshBrands = useCallback(async () => {
    try {
      setBrands(await getBrands(db));
    } catch (error) {
      console.error('Error fetching brands:', error);
    }
  }, [db]);

  // Dimuat ulang saat layar dibuka lagi, supaya hasil restore langsung terlihat.
  useFocusEffect(
    useCallback(() => {
      refreshBrands();
    }, [refreshBrands])
  );

  const saveBrand = useCallback(
    async (input: BrandInput, id?: number) => {
      await saveBrandDB(db, input, id);
      await refreshBrands();
    },
    [db, refreshBrands]
  );

  const deleteBrand = useCallback(
    async (id: number) => {
      await deleteBrandDB(db, id);
      await refreshBrands();
    },
    [db, refreshBrands]
  );

  return { brands, saveBrand, deleteBrand };
}
