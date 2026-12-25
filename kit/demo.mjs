// The demo gives each visitor their own copy of the sample invoices. A copy's code sits at the
// end of its invoice numbers, as in BC-1042-B7QXK. The first character is the week it was made,
// so the dates stay recent; the rest is random. Used by the Unstuck page and by both demo desks.
import { addDays, nextWeekday } from "./dates.mjs";

const SAMPLE_DAY = "2026-12-25"; // the day the sample dates were written for
const CHARS = "BCDFGHJKLMNPQRSTVWXZ23456789";
const TAG = new RegExp(`^(.+)-([${CHARS}]{5})$`);

const week = (now) => Math.min(CHARS.length - 1, Math.max(0, Math.floor((now - Date.parse(SAMPLE_DAY)) / (7 * 86400000))));

export function newCopy(now = Date.now(), random = crypto.getRandomValues(new Uint8Array(4))) {
  return CHARS[week(now)] + [...random].map((n) => CHARS[n % CHARS.length]).join("");
}

/** Whether a code is well formed and was made this week. */
export const isCurrent = (copy, now = Date.now()) => new RegExp(`^[${CHARS}]{5}$`).test(copy || "") && copy[0] === CHARS[week(now)];

/** Split BC-1042-B7QXK into its sample number and its copy. Without a code, copy is "". */
export function splitNumber(number) {
  const [, base, copy] = TAG.exec(number) || [null, number, ""];
  return { base, copy };
}

/** Move a sample date forward by whole weeks, so weekdays stay right. */
export const moveDate = (date, copy, now = Date.now()) => date && addDays(date, 7 * (copy ? CHARS.indexOf(copy[0]) : week(now)));

/** The dates shown in the page's example of BC-1042. */
export function exampleDates(now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  return { due: moveDate("2026-12-20", "", now), pay: nextWeekday(addDays(today, 2), "friday") };
}
