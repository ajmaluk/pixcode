#!/usr/bin/env node
/* eslint-disable max-lines -- All-in-one third-party license inventory/notice/gate script; data tables and validation logic maintained together. */
// All-in-one third-party license inventory/notice/gate script
//
// Usage:
//   node scripts/licenses.mjs notices   Generate THIRD-PARTY-NOTICES.md (exact versions, raw copyrights, and license texts)
//   node scripts/licenses.mjs check     Manual gate: exits with code 1 if any package is outside the allowlist or has an unknown license
//
// Data definitions:
// - Installed inventory = recursive set across all workspace node_modules, including nested versions and symlinks.
// - Notice generation: third-party-npm.mjs collects real license files by exact production dependency version.
// - prod classification uses exact versions in the lockfile production graph.
// - Commercial/semi-open checks apply to all installed packages (prod+dev).
import { generateThirdPartyNotices } from "./generate-third-party-notices.mjs";
import { readVerifiedNotices } from "./third-party-notices.mjs";
import {
  isAllowedLicenseIdentifier,
  isReviewedLegacyLicense,
  legacyLicenseIdentifier,
} from "./license-identifiers.mjs";
import { readFile } from "node:fs/promises";
import {
  readWorkspaceProductionGraph,
  scanInstalledPackages,
  missingProductionPackages,
} from "./third-party-npm.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const command = process.argv[2] || "notices";
if (command === "notices") {
  await generateThirdPartyNotices(ROOT);
  process.exit(0);
}

// Identifier gate and notice generation share the workspace graph and recursive scan, without guessing production scope by package name.
const { required, projects } = await readWorkspaceProductionGraph(ROOT);
const ownNames = new Set(projects.map((project) => project.name));
const installed = new Map();
const MANUAL_LICENSE = {
  "exif-parser": "MIT", // In-package LICENSE.md
  khroma: "MIT", // In-package license file
  semaphore: "MIT", // In-package README License section
  "css-value": "MIT", // In-package Readme License section
  "@fig/autocomplete-helpers": "MIT", // In-package LICENSE
  // react-scan dev dependency chain; license field missing, in-package LICENSE is Aiden Bai's standard MIT.
  "@react-grab/cli": "MIT",
};
function normLicense(value) {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(normLicense).join(" OR ");
  return value?.type?.trim() || "(missing)";
}
const scanned = await scanInstalledPackages(ROOT, projects);
missingProductionPackages(required, scanned);
for (const [key, { pkg }] of scanned) {
  if (ownNames.has(pkg.name)) continue;
  installed.set(key, {
    name: pkg.name,
    version: pkg.version,
    license: normLicense(
      pkg.license ?? pkg.licenses ?? legacyLicenseIdentifier(pkg) ?? MANUAL_LICENSE[pkg.name],
    ),
    isProd: required.has(key),
  });
}
// ---------- Classification ----------
function classify(raw) {
  const s = raw.replace(/[()]/g, " ").trim();
  if (s === "(missing)" || s === "missing" || s === "") return "missing";
  if (/^UNLICENSED|SEE LICEN[CS]E IN|UNKNOWN|N\/A$/i.test(s)) return "unresolved";
  const or = s
    .split(/\s+OR\s+/i)
    .map((x) => x.trim())
    .filter(Boolean);
  if (or.length > 1 && or.some((x) => isAllowedLicenseIdentifier(x))) return "green";
  const and = s
    .split(/\s+AND\s+/i)
    .map((x) => x.trim())
    .filter(Boolean);
  if (and.length > 1 && and.every((x) => isAllowedLicenseIdentifier(x))) return "green";
  const t = or[0] || and[0] || s;
  if (/\bAGPL/i.test(t)) return "red-agpl";
  if (/\bLGPL/i.test(t)) return "yellow-lgpl";
  if (/\bGPL/i.test(t)) return "red-gpl";
  if (/^(MPL|EPL|CDDL)/i.test(t)) return "yellow-weak";
  if (/^(BUSL|BSL|Elastic|SSPL|PolyForm|FSL|CAL-1)/i.test(t)) return "red-semiopen";
  if (/^CC-BY-NC/i.test(t)) return "red-nc";
  if (/^CC-BY-(ND|SA)/i.test(t)) return "yellow-cc";
  return isAllowedLicenseIdentifier(t) ? "green" : "review";
}
for (const r of installed.values()) r.bucket = classify(r.license);

// ---------- Build tool license identifier review (not an exemption from binary distribution obligations) ----------
const WEAK_ALLOW = [
  [
    /^lightningcss/,
    "Currently build-only dependency; re-verify MPL source-disclosure obligations if it enters the production graph",
  ],
  // react-scan dev dependency chain. license field is SEE LICENSE IN LICENSE, actual in-package license is Modified MIT:
  // adds two usage restrictions on top of MIT: "no use as ML training data" and "no resale as a paid hosted service".
  // Currently only runs locally/in CI as a dev-time diagnostic tool, not distributed with the product and not in restricted uses; re-review if it enters the production graph.
  [
    /react-doctor$/,
    "Dev-only react-scan diagnostic tool; Modified MIT usage restrictions do not affect internal use, not distributed with the product",
  ],
];
// ---------- Per-item review conclusions for production dependencies: registered by package name and bound to license bucket; re-blocks if license changes ----------
const PROD_REVIEWED = [
  [
    /^@img\/sharp-(libvips-|win32-)/,
    "yellow-lgpl",
    "libvips is distributed as a standalone, replaceable shared library with sharp, used only for real Computer Use screenshots; notice includes full LGPL-3.0 text",
  ],
  [
    /^elkjs$/,
    "yellow-weak",
    "Used only by internal dev docs site apps/dev-docs, not distributed or deployed with the product; used under EPL-2.0",
  ],
];
function weakAllowReason(r) {
  if (r.isProd) {
    for (const [re, bucket, why] of PROD_REVIEWED)
      if (re.test(r.name) && r.bucket === bucket) return why;
    return null;
  }
  for (const [re, why] of WEAK_ALLOW) if (re.test(r.name)) return why;
  return null;
}

if (command === "check") {
  const bad = [];
  for (const r of installed.values()) {
    if (r.bucket === "green" || isReviewedLegacyLicense(r)) continue;
    // Build dependencies with a registered WEAK_ALLOW review conclusion are allowed into the missing/unresolved bucket:
    // their license field is often missing or written as SEE LICENSE IN <file>, so they cannot be auto-classified as yellow;
    // the manual review record itself is the approval conclusion.
    if (!r.isProd && weakAllowReason(r)) continue;
    if (r.bucket.startsWith("yellow") && weakAllowReason(r)) continue;
    bad.push(r);
  }
  if (bad.length) {
    console.error(`✗ License check failed: ${bad.length} package(s) outside allowlist:`);
    for (const r of bad.sort((a, b) => a.name.localeCompare(b.name)))
      console.error(`  [${r.bucket}] ${r.name}@${r.version} -> ${r.license}`);
    console.error(
      "\nAction: replace the dependency, or register a manual review conclusion in WEAK_ALLOW (build deps) / PROD_REVIEWED (prod deps) in scripts/licenses.mjs.",
    );
    process.exit(1);
  }
  await readVerifiedNotices(ROOT, { requireComplete: process.argv.includes("--strict") });
  const reviewRequired =
    JSON.parse(await readFile(path.join(ROOT, "third-party/inventory.json"), "utf8"))
      .reviewRequired ?? [];
  if (reviewRequired.length)
    console.warn(
      `${reviewRequired.length} item(s) pending materials/verification; run \`node scripts/licenses.mjs check --strict\` before release and do not treat a basic check pass as full compliance.`,
    );
  const n = installed.size;
  console.log(
    `✓ License identifier and notice freshness check passed: ${n} installed package(s) (${[...installed.values()].filter((r) => r.bucket.startsWith("yellow")).length} build-dep review item(s)); see third-party/README.md for material limits`,
  );
} else {
  console.error("Usage: node scripts/licenses.mjs [notices|check]");
  process.exit(2);
}
