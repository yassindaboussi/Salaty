"use strict";

// The side panel's week: seven day tiles (like the Hijri calendar), starting on the user's first
// day of the week (core/week.js). Each tile has its day number and five small bars, one per
// prayer, white when prayed (a dash on an excused day). A click selects the day; days after
// today can't be chosen.
const { t } = require("../../core/i18n");
const { byId } = require("../../core/dom");
const fmt = require("../../core/date-format");
const { html, setHtml } = require("../../utils/html");
const { PRAYERS, view } = require("./state");
const { dayOf } = require("./storage");
const { dateOf } = require("./day");

/** The seven days of the selected day's week. */
function weekDays() {
  const selected = dateOf(view.selectedIso);
  const start = fmt.addDays(
    selected,
    -((selected.getDay() - view.firstDay + 7) % 7),
  );
  return Array.from({ length: 7 }, (_, i) => fmt.addDays(start, i));
}

/** @param {Date} d */
function tile(d) {
  const iso = fmt.isoOf(d);
  const day = dayOf(iso);
  const done = PRAYERS.filter((p) => day[p]).length;
  const when = fmt.gregorian(d, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const label = `${when}: ${day.excused ? t("trackerExcused") : `${done}/${PRAYERS.length}`}`;
  const cls = [
    "pt-tile",
    iso === view.selectedIso ? "is-selected" : "",
    iso === view.todayIso ? "is-today" : "",
    day.excused ? "is-excused" : "",
  ].join(" ");
  return html`<button
    type="button"
    class="${cls}"
    data-iso="${iso}"
    aria-pressed="${iso === view.selectedIso}"
    aria-label="${label}"
    ${iso > view.todayIso ? "disabled" : ""}
  >
    <span class="pt-tile-wd">${fmt.weekdayName(d.getDay(), "narrow")}</span>
    <span class="pt-tile-dn">${fmt.gregorian(d, { day: "numeric" })}</span>
    <span class="pt-tile-marks" aria-hidden="true">
      ${PRAYERS.map(
        (p) =>
          html`<span class="pt-tile-mark${day[p] ? " is-on" : ""}"></span>`,
      )}
    </span>
  </button>`;
}

function renderWeek() {
  const days = weekDays();
  byId("ptWeekTitle", HTMLElement).textContent = fmt.gregorianRange(
    days[0],
    days[6],
    { year: undefined },
  );
  byId("ptNextWeek", HTMLButtonElement).disabled = days
    .map(fmt.isoOf)
    .includes(view.todayIso);
  setHtml(byId("ptWeek", HTMLElement), html`${days.map(tile)}`);
}

module.exports = { renderWeek };
