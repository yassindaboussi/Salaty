"use strict";

// The prayer tracker page. Its parts:
//   day.js       the selected day: each prayer "On time" / "Late", and "Excused day"
//   week.js      the week around it, a grid of the five prayers by seven days
//   stats.js     the last 30 days, prayer by prayer
//   storage.js   the marks, only on this computer (localStorage)
//   state.js     the selected day, the first day of the week, today's prayer times
// Today's prayer times come from the main process (the ones Home shows); without them every
// prayer of today can be marked.
const { ipcRenderer } = require("electron");
const { state } = require("../../core/store");
const { firstDayOfWeek } = require("../../core/week");
const { byId } = require("../../core/dom");
const fmt = require("../../core/date-format");
const { view } = require("./state");
const {
  loadDays,
  setMark,
  markOf,
  setExcused,
  STORAGE_KEY,
} = require("./storage");
const { renderDay, dateOf } = require("./day");
const { renderWeek } = require("./week");
const { renderStats } = require("./stats");

function renderAll() {
  renderDay();
  renderWeek();
  renderStats();
}

/** @param {string} iso */
function select(iso) {
  if (iso > view.todayIso) return;
  view.selectedIso = iso;
  renderAll();
}

/** @param {number} days */
function shift(days) {
  const iso = fmt.isoOf(fmt.addDays(dateOf(view.selectedIso), days));
  select(iso > view.todayIso ? view.todayIso : iso);
}

async function loadTimings() {
  try {
    view.timings =
      (await ipcRenderer.invoke("get-prayer-data"))?.timings ?? null;
  } catch {
    view.timings = null; // offline and never loaded: all of today can be marked
  }
}

/** A new day, or a prayer's time came: what can be marked changes. */
async function tick() {
  const today = fmt.todayIso();
  if (today !== view.todayIso) {
    if (view.selectedIso === view.todayIso) view.selectedIso = today;
    view.todayIso = today;
    await loadTimings();
  }
  renderAll();
}

function bindControls() {
  byId("ptPrayers", HTMLElement).addEventListener("click", (e) => {
    const button = /** @type {Element} */ (e.target).closest("button");
    const item = button?.closest(".pt-item");
    if (
      !(button instanceof HTMLButtonElement) ||
      !(item instanceof HTMLElement)
    )
      return;
    const prayer = String(item.dataset.prayer);
    const mark = markOf(view.selectedIso, prayer);
    const late = button.classList.contains("pt-late");
    // the card: prayed on time / not marked; the chip: late / on time
    if (late)
      setMark(view.selectedIso, prayer, mark === "late" ? "ontime" : "late");
    else setMark(view.selectedIso, prayer, mark ? null : "ontime");
    renderAll();
    // drawn again: the focus goes back to the same button
    const item2 = `.pt-item[data-prayer="${prayer}"]`;
    const again =
      document.querySelector(`${item2} ${late ? ".pt-late" : ".pt-prayer"}`) ??
      document.querySelector(`${item2} .pt-prayer`);
    if (again instanceof HTMLElement) again.focus();
  });
  byId("ptExcused", HTMLInputElement).addEventListener("change", (e) => {
    setExcused(
      view.selectedIso,
      /** @type {HTMLInputElement} */ (e.target).checked,
    );
    renderAll();
  });
  byId("ptWeek", HTMLElement).addEventListener("click", (e) => {
    const button = /** @type {Element} */ (e.target).closest("[data-iso]");
    if (button instanceof HTMLButtonElement && !button.disabled)
      select(String(button.dataset.iso));
  });
  byId("ptPrevWeek", HTMLButtonElement).addEventListener("click", () =>
    shift(-7),
  );
  byId("ptNextWeek", HTMLButtonElement).addEventListener("click", () =>
    shift(7),
  );
  byId("ptBackToday", HTMLButtonElement).addEventListener("click", () =>
    select(view.todayIso),
  );
  // marked in another window of the app
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    loadDays();
    renderAll();
  });
}

async function initPrayerTracker() {
  view.firstDay = firstDayOfWeek(state.settings);
  view.todayIso = fmt.todayIso();
  view.selectedIso = view.todayIso;
  loadDays();
  bindControls();
  await loadTimings();
  renderAll();
  setInterval(tick, 60_000);
}

module.exports = { initPrayerTracker };
