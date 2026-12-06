"use strict";

// Builds the bundled Quran translations from QuranEnc.com (King Fahd Complex / Rowwad, free to
// republish with credit, text unchanged, version shown: https://quranenc.com/en/home/api/).
//
//   node scripts/build-quranenc.js <cache folder>
//
// Downloads each chosen translation once as SQLite into the cache folder (kept, so a second run
// does not download again), then writes src/renderer/data/translation-<id>.json
// ({ source, version, surahs: string[][] }) and data/quranenc-translations.json (the list the
// reader offers). Only two things are taken out of the text, both as QuranEnc's own API offers:
// the ayah number written at the start ("3. ") and the footnote marks ("[1]").
const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const OUT = path.join(__dirname, "..", "src", "renderer", "data");
const API = "https://quranenc.com/api/v1/translations/list";
const SQLITE = (key) => `https://quranenc.com/downloads/sqlite/${key}.sqlite`;
const TOTAL = 6236;

/** id in the app (language first) → QuranEnc key, and the language's own name */
const CHOSEN = [
  ["fr.rashid", "french_rashid", "Français"],
  ["es.garcia", "spanish_garcia", "Español"],
  ["de.bubenheim", "german_bubenheim", "Deutsch"],
  ["tr.rwwad", "turkish_rwwad", "Türkçe"],
  ["id.affairs", "indonesian_affairs", "Bahasa Indonesia"],
  ["ur.junagarhi", "urdu_junagarhi", "اردو"],
  ["bn.rwwad", "bengali_rwwad", "বাংলা"],
  ["fa.ih", "persian_ih", "فارسی"],
  ["pt.nasr", "portuguese_nasr", "Português"],
  ["nl.center", "dutch_center", "Nederlands"],
  ["bs.rwwad", "bosnian_rwwad", "Bosanski"],
  ["sq.nahi", "albanian_nahi", "Shqip"],
  ["hi.omari", "hindi_omari", "हिन्दी"],
  ["sw.rwwad", "swahili_rwwad", "Kiswahili"],
  ["zh.makin", "chinese_makin", "中文"],
];

const LEADING_NUMBER = /^\s*[(]?\d+[).-]?\s*/; // "3. " / "(3) " at the start
const FOOTNOTE_MARK = /\s*\[\d+\]/g; // "[1]"

/** @param {string} url @param {string} file */
async function download(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

/** @param {string} file */
function surahsOf(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  const rows = db
    .prepare(
      "SELECT sura, aya, translation FROM translations ORDER BY sura, aya",
    )
    .all();
  db.close();
  if (rows.length !== TOTAL)
    throw new Error(`${file}: expected ${TOTAL} ayahs, got ${rows.length}`);
  /** @type {string[][]} */
  const surahs = Array.from({ length: 114 }, () => []);
  for (const r of rows) {
    const list = surahs[Number(r.sura) - 1];
    if (Number(r.aya) !== list.length + 1)
      throw new Error(`${file}: ayah out of order at ${r.sura}:${r.aya}`);
    const raw = String(r.translation ?? "");
    // only the ayah's own number (some translations don't write it)
    const lead = raw.match(LEADING_NUMBER);
    const text = (
      lead && Number(lead[0].replace(/\D/g, "")) === Number(r.aya)
        ? raw.slice(lead[0].length)
        : raw
    )
      .replace(FOOTNOTE_MARK, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) throw new Error(`${file}: empty ayah ${r.sura}:${r.aya}`);
    list.push(text);
  }
  return surahs;
}

async function main() {
  const cache = process.argv[2];
  if (!cache)
    throw new Error("usage: node scripts/build-quranenc.js <cache folder>");
  fs.mkdirSync(cache, { recursive: true });
  const list = (await (await fetch(API)).json()).translations;
  const catalogue = [];
  for (const [id, key, language] of CHOSEN) {
    const info = list.find((/** @type {any} */ t) => t.key === key);
    if (!info) throw new Error(`${key} is not in the QuranEnc list`);
    const file = path.join(cache, `${key}-${info.version}.sqlite`);
    await download(SQLITE(key), file);
    const translator = String(info.title).split(" - ").slice(1).join(" - ");
    const source = `${info.title}, version ${info.version}, from QuranEnc.com (https://quranenc.com/en/browse/${key})`;
    fs.writeFileSync(
      path.join(OUT, `translation-${id}.json`),
      JSON.stringify({ source, version: info.version, surahs: surahsOf(file) }),
    );
    catalogue.push({
      id,
      key,
      lang: id.split(".")[0],
      language,
      name: translator,
      version: info.version,
    });
    console.log(`${id}  ${key} ${info.version}`);
  }
  fs.writeFileSync(
    path.join(OUT, "quranenc-translations.json"),
    `${JSON.stringify(catalogue, null, 2)}\n`,
  );
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
