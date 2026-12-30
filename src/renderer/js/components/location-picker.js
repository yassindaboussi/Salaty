"use strict";

// The settings page's location: the city search box and "Auto Detect Location". Both change
// the active saved location (`save`).
const { ipcRenderer } = require("electron");
const { t } = require("../core/i18n");
const { state } = require("../core/store");
const { byId, queryAll } = require("../core/dom");
const { showToast } = require("../core/toast");
const { createCitySearch } = require("./city-search");
const { detectLocation } = require("../services/locations");
const { isCoords, placeOf } = require("../../../shared/location");

/** @typedef {import("../../../shared/location").Place} Place */

// Set by the home page's "Choose your city" (city-check.js): the box is ready to type in
const OPEN_CITY_SEARCH = "settingsOpenCitySearch";

/** @param {HTMLInputElement} input */
function openIfAsked(input) {
  try {
    if (!sessionStorage.getItem(OPEN_CITY_SEARCH)) return;
    sessionStorage.removeItem(OPEN_CITY_SEARCH);
  } catch {
    return; // storage unavailable
  }
  input.focus({ preventScroll: true });
  input.scrollIntoView(
    // "container" (Chromium 140+) is not in TypeScript's DOM types yet
    /** @type {ScrollIntoViewOptions} */ ({
      block: "center",
      container: "nearest",
    }),
  );
}

/** @param {(place: Place) => Promise<boolean>} save */
function initLocationPicker(save) {
  const input = byId("cityInput", HTMLInputElement);
  const search = createCitySearch(input, choose);
  const hint = byId("cityHint", HTMLElement);
  const inexactHint = byId("cityInexactHint", HTMLElement);

  function showCurrent() {
    search.show(state.settings);
    // saved by name before the city search, and several towns have this name
    const isExact = isCoords(state.settings.coords) && !state.settings.guessed;
    hint.hidden = !isExact;
    inexactHint.hidden = isExact;
  }

  /** @param {Place} place */
  async function choose(place) {
    const saved = await save(place);
    showCurrent();
    if (saved) showToast(t("locationUpdated"), "success");
  }

  const detectBtn = byId("detectLocationBtn", HTMLButtonElement);
  detectBtn.addEventListener("click", async () => {
    detectBtn.disabled = true;
    detectBtn.classList.add("loading");
    const place = await detectLocation(); // shows its own error
    if (place) await choose(place);
    detectBtn.disabled = false;
    detectBtn.classList.remove("loading");
  });

  // another saved location was activated or edited in "Manage Saved Locations"
  ipcRenderer.on("location-changed", async () => {
    const settings = await ipcRenderer.invoke("get-settings").catch(() => null);
    if (!settings) return;
    Object.assign(state.settings, placeOf(settings));
    showCurrent();
  });

  queryAll("[data-place-source]", HTMLElement).forEach((link) =>
    link.addEventListener("click", () =>
      ipcRenderer.invoke("open-external", link.dataset.placeSource),
    ),
  );
  showCurrent();
  openIfAsked(input);
}

module.exports = { initLocationPicker, OPEN_CITY_SEARCH };
