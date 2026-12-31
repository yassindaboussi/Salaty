"use strict";

// Compares the names of towns as different sources spell them: "Ar Rawdah" and "Ar-Rawḑah",
// "Az Zarqa'" and "Zarqa", "Jarash" and "Jerash".

// The Arabic article, as it is written before the letter that follows it
const ARTICLE = /^(?:al|el|ad|an|ar|as|ash|at|az)[\s-]+/i;
const APOSTROPHES = /['’‘`\p{Lm}]/gu;

/**
 * Without apostrophes and the Arabic article: what the search finds more easily.
 * @param {string} name
 */
const bareName = (name) =>
  name.replace(APOSTROPHES, "").trim().replace(ARTICLE, "");

/**
 * Letters and digits only, lower case, no accents.
 * @param {string} name
 */
const letters = (name) =>
  bareName(name)
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

/** @param {string} a @param {string} b */
const isSameName = (a, b) => letters(a) === letters(b);

/**
 * How many letters to add, remove or change to get from one word to the other (Levenshtein).
 * @param {string} a @param {string} b
 */
function lettersApart(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length];
}

/**
 * Another spelling of the name: one letter apart, two in a long name. Short names are too
 * easily another town's.
 * @param {string} a @param {string} b
 */
function isSimilarName(a, b) {
  const [x, y] = [letters(a), letters(b)];
  const shorter = Math.min(x.length, y.length);
  if (shorter < 5) return false;
  return lettersApart(x, y) <= (shorter < 9 ? 1 : 2);
}

module.exports = { bareName, isSameName, isSimilarName };
