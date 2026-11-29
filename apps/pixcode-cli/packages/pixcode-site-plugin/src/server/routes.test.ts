import { describe, expect, it } from "vitest";
import { resourcePath } from "./routes.ts";

const SITE = "1978123456789012480";
const DEP = "1978123456789012481";

describe("resourcePath", () => {
  it.each([
    ["pixcode-site://usage", "/api/v1/sites/usage"],
    ["pixcode-site://plans", "/api/v1/sites/plans"],
    ["pixcode-site://sites", "/api/v1/sites"],
    ["pixcode-site://sites?cursor=", "/api/v1/sites"],
    [
      "pixcode-site://sites?cursor=a%2Fb&limit=20",
      "/api/v1/sites?cursor=a%2Fb&limit=20",
    ],
    [`pixcode-site://sites/${SITE}`, `/api/v1/sites/${SITE}`],
    [
      `pixcode-site://sites/${SITE}/deployments?cursor=x`,
      `/api/v1/sites/${SITE}/deployments?cursor=x`,
    ],
    [
      `pixcode-site://sites/${SITE}/deployments/${DEP}`,
      `/api/v1/sites/${SITE}/deployments/${DEP}`,
    ],
    [`pixcode-site://sites/${SITE}/cover`, `/api/v1/sites/${SITE}/cover`],
    [`pixcode-site://sites/${SITE}/analytics`, `/api/v1/sites/${SITE}/analytics`],
    [
      `pixcode-site://sites/${SITE}/analytics?range=30d`,
      `/api/v1/sites/${SITE}/analytics?range=30d`,
    ],
    [
      `pixcode-site://sites/analytics/pv24h?siteIds=${SITE},${DEP}`,
      `/api/v1/sites/analytics/pv24h?siteIds=${SITE}%2C${DEP}`,
    ],
    [
      `pixcode-site://sites/${SITE}/deployments/${DEP}/logs?offset=12`,
      `/api/v1/sites/${SITE}/deployments/${DEP}/logs?offset=12`,
    ],
  ])("maps %s", (uri, path) => {
    expect(resourcePath(uri)).toBe(path);
  });

  it.each([
    "pixcode-site://other",
    "https://sites/1",
    "pixcode-site://usage?cursor=1",
    "pixcode-site://plans?limit=1",
    "pixcode-site://plans/free",
    "pixcode-site://sites/abc",
    "pixcode-site://sites/0123",
    "pixcode-site://sites/1/deployments/2/logs/extra",
    "pixcode-site://sites/1/cover/2",
    "pixcode-site://sites/1/cover?offset=1",
    "pixcode-site://sites/1/settings",
    "pixcode-site://sites/1/deployments/2/logs?offset=-1",
    "pixcode-site://sites?limit=1e3",
    "pixcode-site://sites?cursor=a&cursor=b",
    "pixcode-site://sites/1/deployments/2?offset=1",
    "pixcode-site://user@sites",
    "pixcode-site://sites/..%2Fusage",
    "pixcode-site://sites/1/analytics?range=1y",
    "pixcode-site://sites/1/analytics?offset=1",
    "pixcode-site://sites/1/analytics/pages",
    "pixcode-site://sites/analytics",
    "pixcode-site://sites/analytics/pv24h?siteIds=1,abc",
    `pixcode-site://sites/analytics/pv24h?siteIds=${Array(21).fill("1").join(",")}`,
    "pixcode-site://sites/analytics/pv24h?range=24h",
    "not a uri",
  ])("rejects %s", (uri) => {
    expect(resourcePath(uri)).toBeUndefined();
  });
});
