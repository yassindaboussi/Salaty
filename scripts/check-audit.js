"use strict";
/**
 * check-audit.js: fails when `npm audit` reports a moderate (or worse) advisory that is not
 * on the accepted list below. Run in CI (`npm run audit`); needs the network.
 *
 * All packages are checked, dev ones too: Electron is a devDependency (electron-builder
 * requires that) but its runtime ships inside the installer.
 *
 * Accept an advisory only when it has no fix and cannot be reached in our use, and say why.
 * The script tells you when an accepted advisory is no longer reported, so it can be removed.
 */

const { execSync } = require("child_process");

/** @type {Record<string, string>} advisory id -> why it is accepted */
const ACCEPTED = {
  // only fixed in minimatch 11; electron-builder, asar and glob still need 3 / 5 / 9. Build-time
  // only (not in the installer), and the patterns are our own, never user input.
  "GHSA-g3hv-75wg-m249": "minimatch: build tools only, our own glob patterns",
  // Dec 2026: electron-builder 26.18 (the newest) still needs tar 7, glob 7 and old minimatch.
  // Build-time only (not in the installer); they only read our own files and the build
  // tools electron-builder downloads, never user input.
  "GHSA-c6wh-w8c3-cv3g": "glob: build tools only, our own glob patterns",
  "GHSA-c859-jr93-m5j4": "minimatch: build tools only, our own glob patterns",
  "GHSA-25mm-r35j-6hgm":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-mhqm-9wj8-w7r4":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-jmj2-9c5q-vw73":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-hqgx-p3r3-2cfg":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-gvrf-jx37-rjv5":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-6wwr-g865-f46r":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-4pf9-5fpx-xmr6":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-3wwj-8j6r-q339":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-98v3-7xjr-fg83":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-wpwg-r92p-fjjh":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-rgjp-p5j7-w36x":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-qv2w-fc3h-pm27":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-p96f-8xj2-g85p":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-mpg7-vg3p-wc3m":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-ffhw-4r4q-5cwv":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-7c32-79xj-j3jp":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-72fp-85cc-g945":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-xm6h-2993-3ch9":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-9hmx-4f52-v64x":
    "tar: electron-builder only, unpacks its own build tools at build time",
  "GHSA-9239-v992-p74f":
    "tar: electron-builder only, unpacks its own build tools at build time",
};

const BLOCKING = new Set(["moderate", "high", "critical"]);

let report;
try {
  report = execSync("npm audit --json", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
} catch (err) {
  // npm audit exits with 1 when it finds anything; the JSON is still on stdout
  report = err.stdout;
}

let data;
try {
  data = JSON.parse(report);
} catch {
  console.error("check-audit: could not read the npm audit report");
  process.exit(1);
}
if (data.error) {
  console.error(
    "check-audit: npm audit failed:",
    data.error.summary ?? data.error,
  );
  process.exit(1);
}

// advisory id -> { severity, title, packages }
const advisories = new Map();
for (const [pkg, vuln] of Object.entries(data.vulnerabilities ?? {})) {
  for (const via of vuln.via) {
    if (typeof via === "string") continue; // "depends on a vulnerable package"
    const id = via.url?.split("/").pop() ?? String(via.source);
    const entry = advisories.get(id) ?? {
      severity: via.severity,
      title: via.title,
      packages: new Set(),
    };
    entry.packages.add(pkg);
    advisories.set(id, entry);
  }
}

const blocking = [...advisories].filter(
  ([id, a]) => BLOCKING.has(a.severity) && !Object.hasOwn(ACCEPTED, id),
);
const stale = Object.keys(ACCEPTED).filter((id) => !advisories.has(id));

for (const id of stale)
  console.warn(
    `check-audit: ${id} is no longer reported; remove it from ACCEPTED`,
  );

if (blocking.length) {
  for (const [id, a] of blocking)
    console.error(
      `${a.severity.padEnd(8)} ${id}  ${[...a.packages].join(", ")}: ${a.title}`,
    );
  console.error(
    `\ncheck-audit: ${blocking.length} advisory(ies) to fix (try \`npm audit fix\`, never --force blindly)`,
  );
  process.exit(1);
}

const accepted = [...advisories.keys()].filter((id) =>
  Object.hasOwn(ACCEPTED, id),
);
console.log(
  `check-audit: no unaccepted advisories (${accepted.length} accepted: ${accepted.join(", ") || "none"})`,
);
