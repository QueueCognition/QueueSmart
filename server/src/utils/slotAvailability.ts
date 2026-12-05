export type SlotStatus = "available" | "booked" | "conflict";

export interface SlotAvailability {
  timeSlot: string;
  status: SlotStatus;
}
export function buildSlotAvailability(
  slots: readonly string[],
  bookedSlots: readonly string[],
  ownSlots: readonly string[],
): SlotAvailability[] {
  const booked = new Set(bookedSlots);
  const own = new Set(ownSlots);

  return slots.map((timeSlot) => {
    if (booked.has(timeSlot)) return { timeSlot, status: "booked" };
    if (own.has(timeSlot)) return { timeSlot, status: "conflict" };
    return { timeSlot, status: "available" };
  });
}
