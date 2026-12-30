"use strict";

// Home page: today's prayers (components/prayer-times.js), the location switcher, the
// Islamic-events banner, the offline banner and the new-version dialog (components/update-dialog.js).
const { ipcRenderer } = require("electron");
const { state } = require("../core/store");
const screenSizeManager = require("../core/screen-size");
const { revealPage } = require("../app/app-shell");
const {
  loadPrayerTimes,
  updateCurrentAndNextPrayer,
} = require("../components/prayer-times");
const {
  initLocationSwitcher,
  updateLocationSwitcher,
} = require("../components/location-switcher");
const { initOfflineBanner } = require("../components/offline-banner");
const { openFeedbackDialog } = require("../components/feedback-dialog");
const { initUpdateDialog } = require("../components/update-dialog");
const { setupConnectionRecovery } = require("../services/connection-recovery");
const analytics = require("../services/analytics");
const { byId } = require("../core/dom");
const { placeOf } = require("../../../shared/location");

/** @type {ReturnType<typeof setInterval> | null} */
let _prayerTick = null;

// The desktop widget toggle. Main owns the open/closed state and announces every change
// ("prayer-widget-state"), so the button also turns off when the widget is closed from its
// own × button, and shows the right state after this page is reloaded.
function initPrayerWidgetButton() {
  const btn = document.getElementById("prayerWidgetBtn");
  if (!btn) return;

  const show = (open) => {
    btn.classList.toggle("widget-toggle-btn--active", open === true);
    btn.setAttribute("aria-pressed", String(open === true));
  };

  // listen first, then ask: no change can slip in between
  ipcRenderer.on("prayer-widget-state", (_e, open) => show(open));
  ipcRenderer.invoke("get-prayer-widget-state").then(show, () => show(false));

  let busy = false;
  btn.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    try {
      show(await ipcRenderer.invoke("toggle-prayer-widget"));
    } finally {
      busy = false;
    }
  });
}

async function initHomePage() {
  initOfflineBanner();
  initLocationSwitcher();
  initUpdateDialog();
  setupConnectionRecovery(loadPrayerTimes, "Home");

  const navigateTo = (page) => {
    ipcRenderer.invoke("navigate-to", page);
  };

  document.getElementById("mainSettingsBtn")?.addEventListener("click", () => {
    analytics.navigation("home", "settings");
    navigateTo("settings");
  });

  document.getElementById("mainFeaturesBtn")?.addEventListener("click", () => {
    analytics.navigation("home", "features");
    navigateTo("features");
  });

  initPrayerWidgetButton();

  document.getElementById("closeEventBanner")?.addEventListener("click", () => {
    byId("eventsBanner", HTMLElement).style.display = "none";
    screenSizeManager.setBannerVisible(false);
  });

  // before the first load: the saved city may be completed meanwhile (location-upgrade.js)
  ipcRenderer.removeAllListeners("location-changed");
  ipcRenderer.on("location-changed", async () => {
    try {
      const fresh = await ipcRenderer.invoke("get-settings");
      if (fresh)
        state.settings = { ...state.settings, ...placeOf(fresh), ...fresh };
      await loadPrayerTimes();
      await updateLocationSwitcher();
    } catch (e) {
      console.error("[Home] location-changed", e);
    }
  });

  revealPage();

  await loadPrayerTimes();

  if (_prayerTick) clearInterval(_prayerTick);
  _prayerTick = setInterval(updateCurrentAndNextPrayer, 1000);
  updateCurrentAndNextPrayer();

  await screenSizeManager.forceApplyScreenSize();

  // the app crashed last time and the user chose "Report a problem" in the crash dialog
  if (await ipcRenderer.invoke("take-crash-report").catch(() => false))
    openFeedbackDialog({ type: "problem", afterCrash: true });
}

module.exports = { initHomePage };
