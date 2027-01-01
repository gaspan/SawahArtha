/**
 * Pure notification planning logic (no expo/react-native imports — testable)
 * Tier 5: debt due reminders, budget overrun warnings, farming schedule reminder.
 */

export interface DebtForNotif {
  id: number;
  /** loan_in = kita berhutang (default), loan_out = orang lain berhutang ke kita. */
  type?: 'loan_in' | 'loan_out';
  counterparty: string;
  /** Nominal yang ditampilkan: sisa tagihan. */
  amount: number;
  due_date: string | null;
  is_settled: number;
}

export interface PlannedNotification {
  id: string;
  title: string;
  body: string;
  triggerAt: Date;
}

export interface BudgetForNotif {
  category: string;
  percentUsed: number;
}

export interface FarmTaskForNotif {
  /** Mis. "Ciherang · Petak Utara" */
  label: string;
  title: string;
  startDate: string;
  status: string;
}

export const REMINDER_HOUR = 9; // hutang & anggaran
export const FARM_HOUR = 7; // pengingat jadwal tani
export const LEAD_DAYS = 3; // pengingat N hari sebelum jatuh tempo

export function debtDueDateToDate(dueDate: string): Date | null {
  const d = new Date(`${dueDate}T00:00:00`);
  if (isNaN(d.getTime())) return null;
  return d;
}

/**
 * Build one-shot reminders for unsettled debts:
 * - 3 days before due date (09:00)
 * - on due date (09:00) — "jatuh tempo hari ini"
 * - if already overdue and unsettled: next morning (09:00) — "masih belum lunas"
 */
export function computeDebtNotifications(
  debts: DebtForNotif[],
  now: Date
): PlannedNotification[] {
  const out: PlannedNotification[] = [];
  for (const debt of debts) {
    if (debt.is_settled || !debt.due_date) continue;
    const due = debtDueDateToDate(debt.due_date);
    if (!due) continue;
    const fmt = formatIDRShort(debt.amount);
    const receivable = debt.type === 'loan_out';
    const label = receivable ? 'Piutang' : 'Hutang';

    const lead = new Date(due);
    lead.setDate(lead.getDate() - LEAD_DAYS);
    lead.setHours(REMINDER_HOUR, 0, 0, 0);
    if (lead.getTime() > now.getTime()) {
      out.push({
        id: `debt_lead_${debt.id}`,
        title: `${label} segera jatuh tempo ⏰`,
        body: `${debt.counterparty} · ${fmt} jatuh tempo ${LEAD_DAYS} hari lagi.`,
        triggerAt: lead,
      });
    }

    const dayOf = new Date(due);
    dayOf.setHours(REMINDER_HOUR, 0, 0, 0);
    if (dayOf.getTime() > now.getTime()) {
      out.push({
        id: `debt_due_${debt.id}`,
        title: `${label} jatuh tempo hari ini ⚠️`,
        body: receivable
          ? `Tagih piutang dari ${debt.counterparty} sebesar ${fmt}.`
          : `Segera lunasi hutang ke ${debt.counterparty} sebesar ${fmt}.`,
        triggerAt: dayOf,
      });
    }

    if (dayOf.getTime() <= now.getTime()) {
      const next = new Date(now);
      next.setDate(next.getDate() + 1);
      next.setHours(REMINDER_HOUR, 0, 0, 0);
      if (next.getTime() > now.getTime()) {
        out.push({
          id: `debt_overdue_${debt.id}`,
          title: `${label} belum lunas 🔴`,
          body: `${label} ${receivable ? 'dari' : 'ke'} ${debt.counterparty} (${fmt}) melewati jatuh tempo.`,
          triggerAt: next,
        });
      }
    }
  }
  return out;
}

/** Satu pengingat pukul 07.00 per hari jadwal; beberapa petak pada hari yang sama digabung. */
export function computeFarmNotifications(tasks: FarmTaskForNotif[], now: Date): PlannedNotification[] {
  const byDate = new Map<string, FarmTaskForNotif[]>();
  for (const t of tasks) {
    if (t.status !== 'upcoming' && t.status !== 'due') continue;
    byDate.set(t.startDate, [...(byDate.get(t.startDate) ?? []), t]);
  }
  const out: PlannedNotification[] = [];
  for (const [date, list] of [...byDate].sort(([a], [b]) => a.localeCompare(b))) {
    const triggerAt = new Date(`${date}T00:00:00`);
    triggerAt.setHours(FARM_HOUR, 0, 0, 0);
    if (triggerAt.getTime() <= now.getTime()) continue;
    out.push({
      id: `farm_${date}`,
      title: list.length === 1 ? `Jadwal tani: ${list[0].title} 🌾` : `${list.length} jadwal tani hari ini 🌾`,
      body:
        list.length === 1
          ? `${list[0].label}. Catat di Jurnal bila sudah dikerjakan.`
          : list.map((t) => `${t.title} (${t.label})`).join(', '),
      triggerAt,
    });
  }
  return out;
}

export interface ComplaintForNotif {
  id: number;
  /** Masalah yang dipilih, atau null bila belum pasti */
  problem: string | null;
  plot_name: string | null;
  recheck_date: string;
}

/** Cek ulang keluhan pukul 07.00 pada harinya; bila sudah lewat, besok pagi. */
export function computeComplaintNotifications(
  complaints: ComplaintForNotif[],
  now: Date
): PlannedNotification[] {
  return complaints.map((c) => {
    const triggerAt = new Date(`${c.recheck_date}T00:00:00`);
    triggerAt.setHours(FARM_HOUR, 0, 0, 0);
    if (triggerAt.getTime() <= now.getTime()) {
      triggerAt.setTime(now.getTime());
      triggerAt.setDate(triggerAt.getDate() + 1);
      triggerAt.setHours(FARM_HOUR, 0, 0, 0);
    }
    const subject = [c.problem ?? 'Keluhan tanaman', c.plot_name].filter(Boolean).join(' · ');
    return {
      id: `complaint_${c.id}`,
      title: 'Cek ulang tanaman 🩺',
      body: `${subject}. Lihat apakah sudah membaik, lalu perbarui di Jurnal.`,
      triggerAt,
    };
  });
}

/**
 * If any budget category is >= 100% (danger) or >= 80% (warning),
 * return the daily summary body; otherwise null.
 */
export function computeBudgetWarningBody(
  budgets: BudgetForNotif[]
): string | null {
  const danger = budgets.filter((b) => b.percentUsed >= 100);
  const warning = budgets.filter(
    (b) => b.percentUsed >= 80 && b.percentUsed < 100
  );
  const parts: string[] = [];
  if (danger.length > 0) {
    parts.push(`${danger.length} kategori lewat anggaran`);
  }
  if (warning.length > 0) {
    parts.push(`${warning.length} kategori mendekati batas`);
  }
  if (parts.length === 0) return null;
  const names = [...danger, ...warning]
    .slice(0, 3)
    .map((b) => b.category)
    .join(', ');
  return `${parts.join(' · ')}: ${names}. Cek anggaran musim aktif.`;
}

function formatIDRShort(amount: number): string {
  if (amount >= 1_000_000) {
    const jt = amount / 1_000_000;
    return `Rp ${jt % 1 === 0 ? jt.toFixed(0) : jt.toFixed(1)}jt`;
  }
  if (amount >= 1_000) {
    return `Rp ${Math.round(amount / 1000)}rb`;
  }
  return `Rp ${Math.round(amount)}`;
}
