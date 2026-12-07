// Site-wide constants, navigation, and per-route SEO metadata.
declare const __PIXCODE_RELEASE_VERSION__: string;

export const GITHUB_URL = "https://github.com/ajmaluk/pixcode";
export const RELEASES_URL = GITHUB_URL + "/releases";
export const RELEASE_VERSION =
  typeof __PIXCODE_RELEASE_VERSION__ === "string" && __PIXCODE_RELEASE_VERSION__.trim()
    ? __PIXCODE_RELEASE_VERSION__.trim()
    : "0.0.0";
export const RELEASE_TAG = `v${RELEASE_VERSION}`;
export const DOWNLOAD_BASE_URL = `${GITHUB_URL}/releases/download/${RELEASE_TAG}`;
export const releaseAssetName = (platform: string) => `PixCode-${RELEASE_VERSION}-${platform}`;
export const releaseFileUrl = (name: string) => `${DOWNLOAD_BASE_URL}/${name}`;
export const releaseAssetUrl = (platform: string) => releaseFileUrl(releaseAssetName(platform));
export const CHECKSUMS_URL = releaseFileUrl("SHA256SUMS.txt");
export const CONTACT_EMAIL = "contact@uthakkan.in";

export const TAGLINE = "AI agent for work and code";

export interface RouteMeta {
  title: string;
  description: string;
  noindex?: boolean;
}

export const ROUTES: Record<string, RouteMeta> = {
  "/": {
    title: "PixCode — AI Agent for Work and Code · Free & Open Source",
    description:
      "PixCode is a free, open-source AI agent for work and code. Bring your own API keys or run local models — your machine, your keys, zero markup.",
  },
  "/downloads": {
    title: "Download PixCode — macOS, Windows, Linux",
    description:
      "Download PixCode for macOS 13+ (.dmg Apple Silicon and Intel), Windows 10/11 (.exe x64 and ARM64), and Linux (.AppImage, .deb, .rpm). Desktop app and CLI included.",
  },
  "/changelog": {
    title: "Changelog — PixCode",
    description: "Every PixCode release: new features, improvements, and fixes, newest first.",
  },
  "/plugins": {
    title: "19 Built-in Plugins — PixCode",
    description:
      "Browse all 19 PixCode built-in plugins: GitHub, GitLab, Canva, Computer Use, Browser Use, Office documents, emulators, and more — with search and category filters.",
  },
  "/models": {
    title: "Models & BYOK — PixCode",
    description:
      "Bring your own API key or run local models. PixCode connects directly to OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter, Groq, Ollama, LM Studio, and custom endpoints.",
  },
  "/pricing": {
    title: "Pricing — PixCode",
    description:
      "PixCode is free to use with your own API key — free for all time. Future PixCode provider models may be free or paid. Login is optional.",
  },
  "/faq": {
    title: "FAQ — PixCode",
    description:
      "Frequently asked questions about PixCode pricing, model keys, privacy, platforms, optional login, updates, and plugins.",
  },
  "/docs": {
    title: "Docs — PixCode",
    description:
      "Getting started with PixCode: install, connect a model provider, run your first task, and enable bundled plugins and integrations.",
  },
  "/terms": {
    title: "Terms of Service — PixCode",
    description:
      "PixCode Terms of Service. PixCode is operated by Muhammed Ajmal U K (UTHAKKAN), Kerala, India. Governed by the laws of India, courts in Kerala.",
  },
  "/privacy": {
    title: "Privacy Policy — PixCode",
    description:
      "PixCode Privacy Policy: your conversations and API keys stay on your machine. Optional Supabase account, update checks, and remote relay explained.",
  },
  "/account": {
    title: "PixCode account",
    description: "Sign in to your PixCode account to sync remote control and share links.",
    noindex: true,
  },
  "/404": {
    title: "Page not found — PixCode",
    description: "This page does not exist.",
    noindex: true,
  },
};

export function pluginMeta(name: string, tagline: string): RouteMeta {
  return {
    title: `${name} Plugin — PixCode`,
    description: tagline,
  };
}

export interface NavItem {
  label: string;
  to: string;
}

export const NAV_ITEMS: NavItem[] = [
  { label: "Why PixCode", to: "/#why" },
  { label: "Features", to: "/#features" },
  { label: "Plugins (19)", to: "/plugins" },
  { label: "Models", to: "/models" },
  { label: "Pricing", to: "/pricing" },
  { label: "FAQ", to: "/faq" },
  { label: "Changelog", to: "/changelog" },
  { label: "Docs", to: "/docs" },
];

export const DOWNLOAD_OPTIONS = [
  {
    os: "mac",
    label: "macOS — Apple Silicon",
    ext: ".dmg · arm64",
    arch: "arm64",
    href: releaseAssetUrl("mac-arm64.dmg"),
  },
  {
    os: "mac",
    label: "macOS — Intel",
    ext: ".dmg · x64",
    arch: "x64",
    href: releaseAssetUrl("mac-x64.dmg"),
  },
  {
    os: "windows",
    label: "Windows",
    ext: ".exe · x64",
    arch: "x64",
    href: releaseAssetUrl("win-x64.exe"),
  },
  {
    os: "windows",
    label: "Windows",
    ext: ".exe · ARM64",
    arch: "arm64",
    href: releaseAssetUrl("win-arm64.exe"),
  },
  {
    os: "linux",
    label: "Linux — AppImage",
    ext: ".AppImage · x64",
    arch: "x64",
    href: releaseAssetUrl("linux-x86_64.AppImage"),
  },
] as const;

export type DetectedOS = "mac" | "windows" | "linux" | null;

export function detectOS(): DetectedOS {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string };
    platform?: string;
  };
  const p = (nav.userAgentData?.platform || nav.platform || "").toLowerCase();
  const ua = navigator.userAgent.toLowerCase();
  if (p.includes("mac") || /macintosh|mac os x/.test(ua)) return "mac";
  if (p.includes("win") || /windows/.test(ua)) return "windows";
  if (p.includes("linux") || /linux/.test(ua)) return "linux";
  return null;
}

export type DetectedArch = "arm64" | "x64" | null;

/**
 * Chromium exposes the CPU architecture through userAgentData; Safari does not, and its
 * `MacIntel` platform string is identical on Apple Silicon and Intel. Return null there rather
 * than marking the wrong installer as detected.
 */
export async function detectArchitecture(): Promise<DetectedArch> {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as Navigator & {
    userAgentData?: {
      getHighEntropyValues?: (
        hints: string[],
      ) => Promise<{ architecture?: string; platform?: string }>;
    };
    platform?: string;
  };
  try {
    const values = await nav.userAgentData?.getHighEntropyValues?.(["architecture", "platform"]);
    if (values?.architecture === "arm") return "arm64";
    if (values?.architecture === "x86") return "x64";
    if (values?.platform === "macOS") return null;
  } catch {
    // Client hints are optional; fall through to the UA/platform checks.
  }
  const ua = navigator.userAgent;
  if (/\b(?:arm64|aarch64)\b/iu.test(ua)) return "arm64";
  if (/\b(?:x86_64|x64|win64|wow64)\b/iu.test(ua)) return "x64";
  if (nav.platform === "Win32" || nav.platform === "Linux x86_64") return "x64";
  return null;
}

export const OS_LABELS: Record<Exclude<DetectedOS, null>, string> = {
  mac: "Download for macOS",
  windows: "Download for Windows",
  linux: "Download for Linux",
};
