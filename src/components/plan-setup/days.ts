/** The day chips (AC 4): 25th, 26th, 28th, the last day of the month, or another day from the 1–31 grid. */
export type DayChoice = "25" | "26" | "28" | "last" | "other";

export const DAYS: { key: DayChoice; label: string; day: number | null }[] = [
  { key: "25", label: "25th", day: 25 },
  { key: "26", label: "26th", day: 26 },
  { key: "28", label: "28th", day: 28 },
  { key: "last", label: "Last day of the month", day: 31 },
  { key: "other", label: "Other day", day: null },
];

/** The chip a monthly day is shown on: one of the fixed chips, or "other" with the day picked in the grid. */
export function dayChoiceFor(day: number): { day: DayChoice; otherDay: number | null } {
  const chip = DAYS.find((d) => d.day === day);
  return chip ? { day: chip.key, otherDay: null } : { day: "other", otherDay: day };
}

/** Her monthly day as the api takes it: 1–31, where 31 is the last day of the month. Null until she picks one. */
export function monthlyDayOf(day: DayChoice, otherDay: number | null): number | null {
  return day === "other" ? otherDay : (DAYS.find((d) => d.key === day)?.day ?? null);
}
