"use strict";

const { startPageWhenReady } = require("../app/app-shell");
const { initPrayerTracker } = require("../pages/prayer-tracker");

startPageWhenReady({
  init: initPrayerTracker,
  screenSize: "tracker-container",
  feature: "prayer-tracker",
});
