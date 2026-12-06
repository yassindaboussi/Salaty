"use strict";

// Builds the bundled short tafsir (Al-Mukhtasar fi Tafsir al-Quran, Tafsir Center for Quranic
// Studies) in the app's three languages, from QuranEnc.com (free to republish with credit, text
// unchanged: https://quranenc.com/en/home/api/).
//
//   node scripts/build-quranenc-tafsir.js <cache folder>
//
// Arabic and French come as SQLite files; English only through the API, one surah at a time
// (114 requests, once: the answers are kept in the cache folder). Writes
// src/renderer/data/tafsir-<lang>.json ({ source, surahs: string[][] }). One passage may explain
// several ayahs: each of them then holds the same text (the reader shows "Ayahs 3–4"). Only the
// ayah numbers written at the start ("3 - 4 - ", "4. ") are taken out.
const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const OUT = path.join(__dirname, "..", "src", "renderer", "data");
const TOTAL = 6236;
const TAFSIR = [
  ["ar", "arabic_mokhtasar"],
  ["en", "english_mokhtasar"],
  ["fr", "french_mokhtasar"],
];
const LEADING_NUMBERS = /^\s*(?:\d+\s*[-.–]\s*)+/; // "3 - 4 - " / "4. "

/** @param {string} url @param {string} file @returns {Promise<boolean>} */
async function download(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return true;
  const res = await fetch(url);
  if (!res.ok) return false;
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return true;
}

const sleep = (/** @type {number} */ ms) =>
  new Promise((r) => setTimeout(r, ms));

/** @param {string} key @param {string} cache @returns {Promise<{ sura: number, aya: number, text: string }[]>} */
async function rowsOf(key, cache) {
  const file = path.join(cache, `${key}.sqlite`);
  if (
    await download(`https://quranenc.com/downloads/sqlite/${key}.sqlite`, file)
  ) {
    const db = new DatabaseSync(file, { readOnly: true });
    const rows = db
      .prepare(
        "SELECT sura, aya, translation FROM translations ORDER BY sura, aya",
      )
      .all();
    db.close();
    return rows.map((r) => ({
      sura: Number(r.sura),
      aya: Number(r.aya),
      text: String(r.translation ?? ""),
    }));
  }
  const rows = [];
  for (let s = 1; s <= 114; s++) {
    const json = path.join(cache, `${key}-${s}.json`);
    if (!fs.existsSync(json)) {
      const res = await fetch(
        `https://quranenc.com/api/v1/translation/sura/${key}/${s}`,
      );
      if (!res.ok) throw new Error(`${key} surah ${s}: ${res.status}`);
      fs.writeFileSync(json, await res.text());
      await sleep(300); // gently: one request at a time
    }
    for (const r of JSON.parse(fs.readFileSync(json, "utf8")).result)
      rows.push({
        sura: Number(r.sura),
        aya: Number(r.aya),
        text: r.translation,
      });
  }
  return rows;
}

async function main() {
  const cache = process.argv[2];
  if (!cache)
    throw new Error(
      "usage: node scripts/build-quranenc-tafsir.js <cache folder>",
    );
  fs.mkdirSync(cache, { recursive: true });
  for (const [lang, key] of TAFSIR) {
    const rows = await rowsOf(key, cache);
    if (rows.length !== TOTAL)
      throw new Error(`${key}: expected ${TOTAL} ayahs, got ${rows.length}`);
    /** @type {string[][]} */
    const surahs = Array.from({ length: 114 }, () => []);
    for (const r of rows) {
      const list = surahs[r.sura - 1];
      if (r.aya !== list.length + 1)
        throw new Error(`${key}: ayah out of order at ${r.sura}:${r.aya}`);
      const text = String(r.text)
        .replace(LEADING_NUMBERS, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!text) throw new Error(`${key}: empty ayah ${r.sura}:${r.aya}`);
      list.push(text);
    }
    const source = `Al-Mukhtasar fi Tafsir al-Quran (Tafsir Center for Quranic Studies), ${key}, from QuranEnc.com`;
    fs.writeFileSync(
      path.join(OUT, `tafsir-${lang}.json`),
      JSON.stringify({ source, surahs }),
    );
    console.log(`tafsir-${lang}  ${key}`);
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
