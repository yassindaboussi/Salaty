"use strict";

// The line under the home page's dates about the saved city:
//   - the app had to guess which town is meant (main/services/location-upgrade.js): the user
//     confirms it or picks another
//   - no prayer times could be found for it: what to do, instead of an empty page
const { ipcRenderer } = require("electron");
const { t } = require("../core/i18n");
const { state } = require("../core/store");
const { html, setHtml } = require("../utils/html");
const screenSizeManager = require("../core/screen-size");
const locations = require("../services/locations");
const { labelOf } = require("./city-search");
const { OPEN_CITY_SEARCH } = require("./location-picker");
const { placeOf } = require("../../../shared/location");

let shown = "";

async function confirmCity() {
  const active = (await locations.getLocations()).find((l) => l.isActive);
  if (!active) return;
  const place = { ...placeOf(active), guessed: undefined };
  await locations.updateLocation(active.id, place); // main then sends "location-changed"
}

function chooseCity() {
  try {
    sessionStorage.setItem(OPEN_CITY_SEARCH, "1");
  } catch {
    // storage unavailable: Settings opens where it was
  }
  ipcRenderer.invoke("navigate-to", "settings");
}

/** @param {boolean} hasTimes the prayer times are on the page */
function showCityCheck(hasTimes) {
  const box = document.getElementById("cityCheck");
  if (!box) return;
  const { city, region, country, guessed } = state.settings;
  const name = labelOf({ city, country: region || country });
  const text = !hasTimes
    ? t("noTimesForCity").replace("{city}", () => name)
    : guessed
      ? t("isThisYourCity").replace("{city}", () => name)
      : "";
  if (text === shown) return;
  shown = text;
  box.hidden = !text;
  setHtml(
    box,
    text
      ? html`<span>${text}</span>
          ${hasTimes ? html`<button type="button" class="city-check-btn" data-city="yes">${t("yesMyCity")}</button>` : ""}
          <button type="button" class="city-check-btn" data-city="choose">${t(hasTimes ? "changeCity" : "chooseCity")}</button>`
      : html``,
  );
  box.onclick = (e) => {
    const button =
      e.target instanceof Element ? e.target.closest("[data-city]") : null;
    if (!(button instanceof HTMLElement)) return;
    if (button.dataset.city === "yes") confirmCity();
    else chooseCity();
  };
  screenSizeManager.forceApplyScreenSize(); // the page is a line taller or shorter
}

module.exports = { showCityCheck };
