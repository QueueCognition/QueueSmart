import type { SlotAvailability } from "../types/queue";
import { toDateKey } from "./dateUtils";

export function slotMinutes(slot?: string): number {
  const match = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(slot ?? "");
  if (!match) return Number.MAX_SAFE_INTEGER;
  const hours = (Number(match[1]) % 12) + (match[3] === "PM" ? 12 : 0);
  return hours * 60 + Number(match[2]);
}

export function isPastSlot(date: string, slot: string, now: Date): boolean {
  const today = toDateKey(now);
  if (date < today) return true;
  if (date > today) return false;
  return slotMinutes(slot) <= now.getHours() * 60 + now.getMinutes();
}

export function recommendSlot(
  slots: readonly SlotAvailability[],
  date: string,
  now: Date,
): string | null {
  const free = slots.find(
    (slot) =>
      slot.status === "available" && !isPastSlot(date, slot.timeSlot, now),
  );
  return free?.timeSlot ?? null;
}
