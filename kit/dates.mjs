// Calendar dates as "YYYY-MM-DD" text, worked out in UTC so no time zone moves a day.
const DAY = 86400000;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text ?? "")) return false;
  const time = Date.parse(text);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === text;
}

/** "2027-01-01" as "1 January 2027". */
export const inWords = (date) => new Date(Date.parse(date)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function addDays(date, days) {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

/** The first given weekday on or after a date. */
export function nextWeekday(date, weekday) {
  const want = WEEKDAYS.indexOf(String(weekday).toLowerCase());
  if (want < 0) throw new Error(`Unknown weekday: ${weekday}`);
  return addDays(date, (want - new Date(Date.parse(date)).getUTCDay() + 7) % 7);
}
