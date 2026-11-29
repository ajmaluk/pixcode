import {
  mapPixCodeEnvToArmsRumEnv,
  type PixCodeRuntimeEnv,
  PIXCODE_ARMS_RUM_ENDPOINT,
  PIXCODE_VERSION,
} from "@pixcode/shared";

/** The browserCollectors of the main process init are injected into the renderer's RumSDK.init(collectors) via autoInject */
export const ARMS_BROWSER_COLLECTORS = {
  perf: true,
  webvitals: true,
  exception: true,
  whiteScreen: true,
  api: true,
  staticResource: true,
  // Turn on click to collect user behavior; the interaction on the desktop is intensive, the reporting volume and noise will increase, and you need to pay attention to ARMS usage
  click: true,
  longTask: true,
} as const;

/** ARMS page name resolution: file:// and dev-server have unified rules, and the main process parseViewName is shared with renderer. */
export function parseArmsViewName(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "file:") {
      const fileName = parsed.pathname.split("/").pop() ?? "index.html";
      return fileName.replace(/\.html$/i, "") || "index";
    }
    const path = parsed.pathname || "/";
    return path.length > 120 ? `${path.slice(0, 120)}…` : path;
  } catch {
    return url.length > 120 ? `${url.slice(0, 120)}…` : url;
  }
}

/** Renderer Browser SDK init configuration (aligned with main process endpoint/env/version) */
export function buildArmsBrowserInitConfig(runtimeEnv: PixCodeRuntimeEnv) {
  return {
    enable: PIXCODE_ARMS_RUM_ENDPOINT !== "",
    version: PIXCODE_VERSION,
    endpoint: PIXCODE_ARMS_RUM_ENDPOINT,
    env: mapPixCodeEnvToArmsRumEnv(runtimeEnv),
    sessionConfig: {
      sampleRate: 1,
    },
    spaMode: false as const,
    parseViewName: parseArmsViewName,
    collectors: { ...ARMS_BROWSER_COLLECTORS },
  };
}
