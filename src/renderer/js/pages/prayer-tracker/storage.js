"use strict";

// What the tracker remembers, only on this computer (localStorage "prayerTracker"):
//   { "2026-12-06": { Fajr: "ontime", Asr: "late", excused: true }, ... }
// A prayer not marked has no key. Anything unexpected in the stored value is dropped on load.
const { PRAYERS } = require("./state");

const KEY = "prayerTracker";

/** @typedef {"ontime" | "late"} Mark */
/** @typedef {{ excused?: true } & Partial<Record<string, Mark>>} DayRecord */

/** @type {Record<string, DayRecord>} */
let days = {};

/** @param {unknown} raw @returns {Record<string, DayRecord>} */
function clean(raw) {
  /** @type {Record<string, DayRecord>} */
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [iso, value] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !value || typeof value !== "object")
      continue;
    /** @type {DayRecord} */
    const day = {};
    for (const p of PRAYERS) {
      const mark = /** @type {any} */ (value)[p];
      if (mark === "ontime" || mark === "late") day[p] = mark;
    }
    if (/** @type {any} */ (value).excused === true) day.excused = true;
    if (Object.keys(day).length) out[iso] = day;
  }
  return out;
}

function loadDays() {
  try {
    days = clean(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    days = {};
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(days));
  } catch (err) {
    console.error("Saving the prayer tracker failed:", err);
  }
}

/** @param {string} iso @returns {DayRecord} */
const dayOf = (iso) => days[iso] ?? {};

/** @param {string} iso @param {string} prayer @returns {Mark | undefined} */
const markOf = (iso, prayer) =>
  /** @type {Mark | undefined} */ (dayOf(iso)[prayer]);

/** Sets or clears a prayer's mark. @param {string} iso @param {string} prayer @param {Mark | null} mark */
function setMark(iso, prayer, mark) {
  const day = { ...dayOf(iso) };
  if (mark) day[prayer] = mark;
  else delete day[prayer];
  put(iso, day);
}

/** @param {string} iso @param {boolean} on */
function setExcused(iso, on) {
  const day = { ...dayOf(iso) };
  if (on) day.excused = true;
  else delete day.excused;
  put(iso, day);
}

/** @param {string} iso @param {DayRecord} day */
function put(iso, day) {
  if (Object.keys(day).length) days[iso] = day;
  else delete days[iso];
  save();
}

/** The first day with anything marked (stats start there, not before). */
const firstDay = () => Object.keys(days).sort()[0] ?? null;

module.exports = {
  loadDays,
  dayOf,
  markOf,
  setMark,
  setExcused,
  firstDay,
  STORAGE_KEY: KEY,
};
