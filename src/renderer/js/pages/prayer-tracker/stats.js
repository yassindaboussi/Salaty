"use strict";

// The side panel: the last 30 days, counted from the first day anything was marked (days before
// that are not "missed"). Excused days and today's prayers that haven't started are left out.
// No streak counter on purpose: a streak that falls to zero after one missed day makes people
// give up, so the panel shows how each prayer is going instead.
const { t } = require("../../core/i18n");
const { byId } = require("../../core/dom");
const fmt = require("../../core/date-format");
const { html, setHtml } = require("../../utils/html");
const { PRAYERS, view } = require("./state");
const { dayOf, firstDay } = require("./storage");
const { hasStarted, dateOf } = require("./day");

const WINDOW = 30;

/** Counts per prayer over the last 30 days. */
function countWindow() {
  const first = firstDay();
  const today = dateOf(view.todayIso);
  /** @type {Record<string, { total: number, ontime: number, late: number }>} */
  const per = Object.fromEntries(
    PRAYERS.map((p) => [p, { total: 0, ontime: 0, late: 0 }]),
  );
  if (!first) return per;
  for (let i = WINDOW - 1; i >= 0; i--) {
    const iso = fmt.isoOf(fmt.addDays(today, -i));
    const day = dayOf(iso);
    if (iso < first || day.excused) continue;
    for (const p of PRAYERS) {
      // today: only what is marked (the day isn't over, nothing is "missed" yet)
      if (!hasStarted(iso, p) || (iso === view.todayIso && !day[p])) continue;
      per[p].total++;
      if (day[p] === "ontime") per[p].ontime++;
      if (day[p] === "late") per[p].late++;
    }
  }
  return per;
}

/** @param {string} key @param {Record<string, number>} values */
const fill = (key, values) =>
  Object.entries(values).reduce(
    (s, [k, v]) => s.replace(`{${k}}`, String(v)),
    t(key),
  );

/** @param {number} n @param {number} of */
const pct = (n, of) => `${of ? Math.round((n / of) * 100) : 0}%`;

function renderStats() {
  const per = countWindow();
  const box = byId("ptStats", HTMLElement);
  let total = 0;
  let done = 0;
  let ontime = 0;
  for (const c of Object.values(per)) {
    total += c.total;
    done += c.ontime + c.late;
    ontime += c.ontime;
  }
  if (!total) {
    setHtml(box, html`<p class="pt-empty">${t("trackerEmpty")}</p>`);
    return;
  }
  setHtml(
    box,
    html`<p class="pt-total">${fill("trackerPrayedOf", { done, total })}</p>
      <p class="pt-total-sub">
        ${fill("trackerOnTimeCount", { count: ontime })}
      </p>
      <ul class="pt-bars">
        ${PRAYERS.map((p) => {
          const c = per[p];
          return html`<li class="pt-bar-row">
            <span class="pt-bar-name">${t(p, "prayerNames")}</span>
            <span class="pt-bar" aria-hidden="true"
              ><span
                class="pt-bar-on"
                style="inline-size: ${pct(c.ontime, c.total)}"
              ></span
              ><span
                class="pt-bar-late"
                style="inline-size: ${pct(c.late, c.total)}"
              ></span
            ></span>
            <span class="pt-bar-num">${c.ontime + c.late}/${c.total}</span>
          </li>`;
        })}
      </ul>
      <p class="pt-legend">
        <span
          ><span class="pt-key pt-key-on" aria-hidden="true"></span
          >${t("trackerOnTime")}</span
        >
        <span
          ><span class="pt-key pt-key-late" aria-hidden="true"></span
          >${t("trackerLate")}</span
        >
      </p>`,
  );
}

module.exports = { renderStats };
