// Page movement: the folding menu bar, the invoice story in the hero, reveals and counters.
import { exampleDates } from "./demo.mjs";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Headline words arrive one after another.
let n = 0;
for (const line of $$("h1 > span")) {
  line.replaceChildren(...line.textContent.split(" ").flatMap((word, i) => {
    const em = Object.assign(document.createElement("em"), { textContent: word });
    em.style.setProperty("--i", n++);
    return i ? [" ", em] : [em];
  }));
}

// The example's dates stay close to today.
const example = exampleDates();
const date = (d, month, year) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month, year, timeZone: "UTC" });
const due = date(example.due, "short"), payDay = date(example.pay, "long");
$$("[data-pay]").forEach((e) => (e.textContent = { long: payDay, short: date(example.pay, "short"), full: date(example.pay, "short", "numeric") }[e.dataset.pay]));

const STORY = [
  { state: "Sent", label: "Due", date: due, po: "missing", foot: "Sent. No word back", next: "No date", now: "Sent, no word back" },
  { state: "Late", label: "Due", date: due, po: "missing", foot: "The due date came and went", next: "No date", now: "Late, and no reason given" },
  { state: "On hold", label: "Due", date: due, po: "missing", foot: "Unstuck asked Harlow’s desk why", next: "No date", now: "Desk says: no PO" },
  { state: "Pay date set", label: "Pay date", date: date(example.pay, "short"), po: "77310", foot: "Handed back with the right number", next: payDay, now: `Paying on ${payDay}` },
];
const story = $("#story"), hero = $("#hero"), nav = $("#nav"), menu = $("#menu");
let step = -1;
function tell(i) {
  if (i === step) return;
  step = i;
  const s = STORY[i];
  story.dataset.step = i;
  $("#s-state span").textContent = s.state;
  $("#s-dl").textContent = s.label;
  $("#s-date").textContent = s.date;
  $("#s-po b").textContent = s.po;
  $("#s-foot").textContent = s.foot;
  $("#s-next").textContent = s.next;
  $("#now").textContent = s.now;
}
function onScroll() {
  nav.classList.toggle("small", scrollY > 40 || innerWidth <= 1040);
  if (innerWidth > 1040) {
    const span = hero.offsetHeight - innerHeight;
    tell(Math.min(3, Math.max(0, Math.floor((scrollY / span) * 4.2))));
  }
}
addEventListener("scroll", onScroll, { passive: true });
addEventListener("resize", onScroll);
onScroll();
tell(Math.max(step, 0));
// On small screens nothing is pinned, so the story plays once when it comes into view.
new IntersectionObserver(([e], watch) => {
  if (!e.isIntersecting || innerWidth > 1040) return;
  watch.disconnect();
  if (still) return tell(3);
  [1, 2, 3].forEach((i) => setTimeout(() => tell(i), i * 1700));
}, { threshold: 0.5 }).observe(story);

const close = () => { nav.classList.remove("open"); menu.setAttribute("aria-expanded", "false"); };
menu.addEventListener("click", () => menu.setAttribute("aria-expanded", String(nav.classList.toggle("open"))));
$("#links").addEventListener("click", close);
addEventListener("keydown", (e) => { if (e.key === "Escape" && nav.classList.contains("open")) { close(); menu.focus(); } });

function count(el) {
  const end = Number(el.dataset.count), suffix = el.dataset.suf || "";
  if (still || end < 10) return;
  const from = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - from) / 1600), v = Math.round(end * (1 - (1 - t) ** 4));
    el.textContent = v.toLocaleString("en-GB") + suffix;
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
$$(".word span").forEach((s, i) => s.style.setProperty("--i", i));
$$(".bars i").forEach((s, i) => s.style.setProperty("--i", i));
for (const group of $$(".bento, .stats dl, .steps, .grid3, .qs")) [...group.querySelectorAll("[data-in]")].forEach((e, i) => e.style.setProperty("--d", `${Math.min(i, 5) * 0.09}s`));
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    seen.unobserve(e.target);
    e.target.classList.add("on");
    e.target.querySelectorAll("[data-count]").forEach(count);
  }
}, { rootMargin: "0px 0px -8% 0px" });
$$("[data-in], .steps, .word").forEach((e) => seen.observe(e));
