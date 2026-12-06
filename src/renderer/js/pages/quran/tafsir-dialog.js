"use strict";

// The short tafsir of an ayah (Al-Mukhtasar fi Tafsir al-Quran, from QuranEnc.com, bundled in
// the app's three languages), in a dialog opened from the 📖 icon of an ayah card or the ayah's
// menu. Built after Quran.com's tafsir view: the Arabic first, a line, then the tafsir; one
// passage may explain several ayahs ("Explains ayahs 3–4"), and Previous / Next go from passage
// to passage within the surah (← → too, mirrored in Arabic). Native <dialog>: Tab stays inside,
// Esc or ✕ or a click outside closes, focus goes back to the icon (W3C APG modal dialog). The
// title is focused on opening (long text: the reader starts at the top, not on a button).
const { ipcRenderer } = require("electron");
const { t, getLanguage } = require("../../core/i18n");
const { byId } = require("../../core/dom");
const { refreshTooltips } = require("../../core/tooltips");
const { html, setHtml } = require("../../utils/html");
const { showToast } = require("../../core/toast");
const { formatNumerals } = require("../../utils/numerals");
const { state, fmt, sep } = require("./state");

const SOURCE_URL = "https://quranenc.com/en/browse/";
const KEYS = {
  ar: "arabic_mokhtasar",
  en: "english_mokhtasar",
  fr: "french_mokhtasar",
};

/** @type {Map<string, Promise<string[][]>>} */
const loaded = new Map();

/** The tafsir in a language, surah by surah (loaded once). @param {string} lang */
function tafsirIn(lang) {
  let data = loaded.get(lang);
  if (!data) {
    data = fetch(`../../data/tafsir-${lang}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`tafsir ${lang}: ${res.status}`);
        return res.json();
      })
      .then((json) => json.surahs);
    data.catch(() => loaded.delete(lang)); // try again next time
    loaded.set(lang, data);
  }
  return data;
}

const tafsirLang = () => {
  const lang = getLanguage();
  return lang === "ar" || lang === "fr" ? lang : "en";
};

/** @type {string[]} the open surah's passages, one per ayah */
let passages = [];
/** @type {HTMLElement | null} */
let opener = null;
let from = 1;
let to = 1;

/** The first and last ayah explained by the passage of an ayah. @param {number} ayah */
function passageAround(ayah) {
  let a = ayah;
  let b = ayah;
  while (a > 1 && passages[a - 2] === passages[ayah - 1]) a--;
  while (b < passages.length && passages[b] === passages[ayah - 1]) b++;
  return [a, b];
}

/** @param {number} ayah */
function show(ayah) {
  [from, to] = passageAround(ayah);
  const surah = state.currentSurah;
  if (!surah) return;
  const lang = tafsirLang();
  const name = getLanguage() === "ar" ? surah.ar : surah.en;
  const ref =
    from === to
      ? `${fmt(surah.n)}:${fmt(from)}`
      : `${fmt(surah.n)}:${fmt(from)}–${fmt(to)}`;
  byId("tafsirHead", HTMLElement).textContent = `${name}${sep()}${ref}`;
  const arabic = state.currentAyahs.filter(
    (a) => a.number >= from && a.number <= to,
  );
  setHtml(
    byId("tafsirBody", HTMLElement),
    html`<p class="tafsir-ayah" lang="ar" dir="rtl">${arabic.map(
      (a) =>
        html`${a.arabic} <span class="tafsir-ayah-num">${formatNumerals(a.number, "arabic")}</span> `,
    )}</p>
      ${from === to ? "" : html`<p class="tafsir-range">${t("quranTafsirRange").replace("{from}", fmt(from)).replace("{to}", fmt(to))}</p>`}
      <p class="tafsir-text" lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}" translate="no">${passages[from - 1] ?? ""}</p>`,
  );
  byId("tafsirBody", HTMLElement).scrollTop = 0;
  byId("tafsirPrev", HTMLButtonElement).disabled = from <= 1;
  byId("tafsirNext", HTMLButtonElement).disabled = to >= passages.length;
  byId("tafsirSourceLink", HTMLElement).dataset.href =
    SOURCE_URL + KEYS[/** @type {keyof typeof KEYS} */ (lang)];
}

/** @param {number} ayah @param {HTMLElement | null} [icon]  the icon that opened it */
async function openTafsir(ayah, icon = null) {
  const surah = state.currentSurah;
  if (!surah || state.riwaya !== "hafs") return;
  try {
    passages = (await tafsirIn(tafsirLang()))[surah.n - 1] ?? [];
  } catch (err) {
    console.error("Tafsir failed:", err);
    showToast(t("quranTafsirError"), "error");
    return;
  }
  // from the ayah menu (removed by now): its number gets the focus back
  opener =
    icon ??
    document.querySelector(
      `#ayahList .ayah-end[data-ayah="${ayah}"], #ayahList [data-action="tafsir"][data-ayah="${ayah}"]`,
    );
  const dialog = byId("tafsirDialog", HTMLDialogElement);
  // the reader's text size, a little smaller than the translation's
  const size = byId("ayahList", HTMLElement).style.getPropertyValue(
    "--q-tr-size",
  );
  if (size) dialog.style.setProperty("--q-tr-size", size);
  show(ayah);
  dialog.showModal();
  byId("tafsirHead", HTMLElement).focus();
}

/** @param {1 | -1} step */
function go(step) {
  if (step > 0 && to < passages.length) show(to + 1);
  if (step < 0 && from > 1) show(from - 1);
}

function bindTafsirDialog() {
  const dialog = byId("tafsirDialog", HTMLDialogElement);
  byId("tafsirClose", HTMLButtonElement).addEventListener("click", () =>
    dialog.close(),
  );
  byId("tafsirPrev", HTMLButtonElement).addEventListener("click", () => go(-1));
  byId("tafsirNext", HTMLButtonElement).addEventListener("click", () => go(1));
  byId("tafsirSourceLink", HTMLButtonElement).addEventListener("click", (e) => {
    const href =
      e.currentTarget instanceof HTMLElement && e.currentTarget.dataset.href;
    if (href) ipcRenderer.invoke("open-external", href);
  });
  dialog.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const rtl = document.dir === "rtl";
    go((e.key === "ArrowRight") !== rtl ? 1 : -1);
    e.preventDefault();
  });
  // a click on the backdrop (outside the box) closes it
  dialog.addEventListener("click", (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= r.left &&
      e.clientX <= r.right &&
      e.clientY >= r.top &&
      e.clientY <= r.bottom;
    if (!inside) dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (opener?.isConnected) opener.focus();
    opener = null;
  });
  refreshTooltips();
}

module.exports = { openTafsir, bindTafsirDialog };
