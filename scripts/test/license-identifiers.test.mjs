import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isAllowedLicenseIdentifier,
  legacyLicenseIdentifier,
  isReviewedLegacyLicense,
} from "../license-identifiers.mjs";

test("The Standard Open Font License falls under the Allowed Category", () => {
  assert.equal(isAllowedLicenseIdentifier("OFL-1.1"), true);
  assert.equal(isAllowedLicenseIdentifier("AGPL-3.0"), false);
});

test("Missing historical license identifiers are only filled in with verified accurate versions", () => {
  assert.equal(legacyLicenseIdentifier({ name: "buffers", version: "0.1.1" }), "MIT/X11");
  assert.equal(legacyLicenseIdentifier({ name: "buffers", version: "0.1.2" }), undefined);
  assert.equal(legacyLicenseIdentifier({ name: "unrelated", version: "0.1.1" }), undefined);
});

test("Old logo review cannot release other versions, other packages, or changed licenses", () => {
  for (const [name, version] of [
    ["buffers", "0.1.1"],
    ["chainsaw", "0.1.0"],
  ]) {
    assert.equal(isReviewedLegacyLicense({ name, version, license: "MIT/X11" }), true);
    assert.equal(isReviewedLegacyLicense({ name, version, license: "AGPL-3.0" }), false);
    assert.equal(isReviewedLegacyLicense({ name, version: "9.9.9", license: "MIT/X11" }), false);
  }
  assert.equal(
    isReviewedLegacyLicense({ name: "unknown", version: "0.1.0", license: "MIT/X11" }),
    false,
  );
});
