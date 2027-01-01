import { useState, useEffect, useCallback } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import * as FileSystem from 'expo-file-system/legacy';
import { useSeason } from '../context/SeasonContext';
import {
  getComplaints,
  saveComplaint as saveComplaintDB,
  updateComplaint as updateComplaintDB,
  deleteComplaint as deleteComplaintDB,
  type Complaint,
  type ComplaintInput,
} from '../database/complaintService';

/** Hapus berkas foto yang tidak dipakai lagi; berkas yang sudah hilang diabaikan. */
export async function discardPhotos(uris: string[]): Promise<void> {
  for (const uri of uris) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
}

export function useComplaints() {
  const db = useSQLiteContext();
  const { selectedSeason } = useSeason();
  const [complaints, setComplaints] = useState<Complaint[]>([]);

  const refreshComplaints = useCallback(async () => {
    try {
      setComplaints(await getComplaints(db, selectedSeason));
    } catch (error) {
      console.error('Error fetching complaints:', error);
    }
  }, [db, selectedSeason]);

  useEffect(() => {
    refreshComplaints();
  }, [refreshComplaints]);

  const saveComplaint = useCallback(
    async (input: ComplaintInput, existing?: Complaint) => {
      const id = await saveComplaintDB(db, selectedSeason, input, existing?.id);
      await discardPhotos(existing?.photos.filter((uri) => !input.photos.includes(uri)) ?? []);
      await refreshComplaints();
      return id;
    },
    [db, selectedSeason, refreshComplaints]
  );

  const updateComplaint = useCallback(
    async (id: number, changes: Parameters<typeof updateComplaintDB>[2]) => {
      await updateComplaintDB(db, id, changes);
      await refreshComplaints();
    },
    [db, refreshComplaints]
  );

  const deleteComplaint = useCallback(
    async (complaint: Complaint) => {
      await deleteComplaintDB(db, complaint.id);
      await discardPhotos(complaint.photos);
      await refreshComplaints();
    },
    [db, refreshComplaints]
  );

  return { complaints, saveComplaint, updateComplaint, deleteComplaint, refreshComplaints };
}
