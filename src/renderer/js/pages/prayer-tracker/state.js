"use strict";

// What the page shows now: the selected day, the week around it, and today's prayer times
// (to know which of today's prayers have started).

const PRAYERS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];

const view = {
  /** "YYYY-MM-DD" */
  todayIso: "",
  /** the day being marked */
  selectedIso: "",
  /** Date#getDay number the week starts on */
  firstDay: 1,
  /** @type {Record<string, string> | null} today's "HH:MM" times, null when unknown */
  timings: null,
};

module.exports = { PRAYERS, view };
