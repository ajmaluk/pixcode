import { contextBridge } from "electron";
import { installRewardsPageBridge, isTrustedRewardsUrl } from "@pixcode/shared";

// Ordinary web pages and three-party navigation cannot inherit the bridge of the invitation page; only the development mode approved by the host allows localhost.
if (
  isTrustedRewardsUrl(window.location.href, {
    dev: process.argv.includes("--pixcode-rewards-dev"),
    e2e: process.env.VITE_PIXCODE_E2E_STORE_BRIDGE === "1",
  })
) {
  contextBridge.executeInMainWorld({ func: installRewardsPageBridge, args: [] });
}
