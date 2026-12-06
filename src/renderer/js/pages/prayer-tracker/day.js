"use strict";

// The selected day, Home style: a ring "2 of 5" at the top, then a card per prayer (its icon,
// name and time, like Home). A click anywhere on a card marks the prayer as prayed on time, a
// second click clears it; a ticked card shows a small "Late" chip to say it was prayed late.
// Today's prayers whose time hasn't come are faded with their time ("at 14:45"). On an excused
// day (period or postnatal bleeding) the cards are faded and can't be marked.
const { t } = require("../../core/i18n");
const { byId } = require("../../core/dom");
const { prayerIcons } = require("../../core/store");
const { clock } = require("../../core/time-format");
const fmt = require("../../core/date-format");
const { html, setHtml } = require("../../utils/html");
const { PRAYERS, view } = require("./state");
const { dayOf } = require("./storage");

const RING = 2 * Math.PI * 26; // circumference of the ring (r = 26)

/** "HH:MM" of a prayer today, without a " (CET)" suffix. @param {string} prayer */
const timeOf = (prayer) => String(view.timings?.[prayer] ?? "").slice(0, 5);

/**
 * Whether a prayer's time has come on a day (past days: yes; future days: no).
 * @param {string} iso @param {string} prayer
 */
function hasStarted(iso, prayer, now = new Date()) {
  if (iso !== view.todayIso) return iso < view.todayIso;
  const time = timeOf(prayer);
  if (!/^\d{2}:\d{2}$/.test(time)) return true; // times unknown: all can be marked
  return now >= fmt.timeOn(now, time);
}

/** @param {string} iso */
function dateOf(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** @param {string} key @param {Record<string, string | number>} values */
const fill = (key, values) =>
  Object.entries(values).reduce(
    (s, [k, v]) => s.replace(`{${k}}`, String(v)),
    t(key),
  );

/** @param {string | undefined} mark */
const statusKey = (mark) =>
  mark === "late"
    ? "trackerLate"
    : mark === "ontime"
      ? "trackerOnTime"
      : "trackerNotMarked";

/**
 * @param {string} prayer @param {string} iso @param {boolean} excused
 * @param {string | undefined} mark
 */
function card(prayer, iso, excused, mark) {
  const name = t(prayer, "prayerNames");
  const time = iso === view.todayIso ? timeOf(prayer) : "";
  const started = hasStarted(iso, prayer);
  const at = fill("trackerAt", { time: time ? clock(time) : "" });
  const status = started ? t(statusKey(mark)) : at;
  const cls = `pt-item${mark ? " is-done" : ""}${started ? "" : " is-locked"}`;
  return html`<li class="${cls}" data-prayer="${prayer}">
    <button
      type="button"
      class="pt-prayer"
      aria-pressed="${Boolean(mark)}"
      aria-label="${name}: ${status}"
      ${started && !excused ? "" : "disabled"}
    >
      <i class="fas fa-${prayerIcons[prayer]} pt-icon" aria-hidden="true"></i>
      <span class="pt-name">${name}</span>
      ${
        started
          ? html`${time ? html`<span class="pt-time">${clock(time)}</span>` : ""}
              <span class="pt-check" aria-hidden="true"
                ><i class="fas ${mark === "late" ? "fa-clock" : "fa-check"}"></i
              ></span>`
          : html`<span class="pt-lock" aria-hidden="true">${at}</span>`
      }
    </button>
    ${
      mark && !excused
        ? html`<button
            type="button"
            class="pt-late"
            aria-pressed="${mark === "late"}"
            aria-label="${name}: ${t("trackerLate")}"
          >
            ${t("trackerLate")}
          </button>`
        : ""
    }
  </li>`;
}

function renderDay() {
  const iso = view.selectedIso;
  const date = dateOf(iso);
  const day = dayOf(iso);
  const isToday = iso === view.todayIso;
  const excused = Boolean(day.excused);
  const done = PRAYERS.filter((p) => day[p]).length;
  byId("ptDayTitle", HTMLElement).textContent = isToday
    ? t("today")
    : fmt.gregorian(date, { weekday: "long" });
  byId("ptDaySub", HTMLElement).textContent = fmt.gregorian(date, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  byId("ptDayCount", HTMLElement).textContent = excused
    ? t("trackerExcused")
    : fill("trackerDayCount", { done, total: PRAYERS.length });
  byId("ptRingNum", HTMLElement).textContent = excused ? "–" : String(done);
  byId("ptRingArc", SVGElement).setAttribute(
    "stroke-dasharray",
    `${excused ? 0 : (RING * done) / PRAYERS.length} ${RING}`,
  );
  byId("ptBackToday", HTMLButtonElement).hidden = isToday;
  byId("ptExcused", HTMLInputElement).checked = excused;
  byId("ptMain", HTMLElement).classList.toggle("is-excused", excused);
  setHtml(
    byId("ptPrayers", HTMLElement),
    html`${PRAYERS.map((p) => card(p, iso, excused, day[p]))}`,
  );
}

module.exports = { renderDay, hasStarted, dateOf };
