import { useState, useEffect, useCallback } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { useSeason } from '../context/SeasonContext';
import {
  getPlantings,
  addPlanting as addPlantingDB,
  updatePlanting as updatePlantingDB,
  setTaskSkipped as setTaskSkippedDB,
  deletePlanting as deletePlantingDB,
  type Planting,
  type PlantingInput,
} from '../database/plantingService';

export function usePlantings() {
  const db = useSQLiteContext();
  const { selectedSeason } = useSeason();
  const [plantings, setPlantings] = useState<Planting[]>([]);

  const refreshPlantings = useCallback(async () => {
    try {
      setPlantings(await getPlantings(db, selectedSeason));
    } catch (error) {
      console.error('Error fetching plantings:', error);
    }
  }, [db, selectedSeason]);

  useEffect(() => {
    refreshPlantings();
  }, [refreshPlantings]);

  const addPlanting = useCallback(
    async (input: PlantingInput) => {
      await addPlantingDB(db, selectedSeason, input);
      await refreshPlantings();
    },
    [db, selectedSeason, refreshPlantings]
  );

  const updatePlanting = useCallback(
    async (planting: Planting, input: PlantingInput) => {
      await updatePlantingDB(db, planting, input);
      await refreshPlantings();
    },
    [db, refreshPlantings]
  );

  const setTaskSkipped = useCallback(
    async (planting: Planting, taskKey: string, skipped: boolean) => {
      await setTaskSkippedDB(db, planting, taskKey, skipped);
      await refreshPlantings();
    },
    [db, refreshPlantings]
  );

  const deletePlanting = useCallback(
    async (id: number) => {
      await deletePlantingDB(db, id);
      await refreshPlantings();
    },
    [db, refreshPlantings]
  );

  return { plantings, addPlanting, updatePlanting, setTaskSkipped, deletePlanting, refreshPlantings };
}
