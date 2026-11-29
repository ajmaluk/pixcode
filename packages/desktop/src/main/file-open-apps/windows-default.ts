import { win32 } from "node:path";
import type { NativeFileApplication } from "./contract.js";

export interface WindowsDefaultAssociation {
  progId?: string | null;
  appId?: string | null;
  executable?: string | null;
}
export interface WindowsFileApplication extends NativeFileApplication {
  progId?: string | null;
  appId?: string | null;
}

const identifier = (value: unknown): string =>
  typeof value === "string" ? value.trim().toLowerCase() : "";
const executable = (value: unknown): string =>
  typeof value === "string" && win32.isAbsolute(value) ? win32.normalize(value).toLowerCase() : "";

/** Only use the effective default identity of the shell, do not treat the original UserChoice or display name as the effective default. */
export function applyWindowsDefaultAssociation(
  applications: readonly WindowsFileApplication[],
  association?: WindowsDefaultAssociation | null,
): NativeFileApplication[] {
  let candidates = [...applications];
  let selectedKey = "";
  if (association) {
    const comparisons = [
      {
        expected: identifier(association.progId),
        actual: (app: WindowsFileApplication) => identifier(app.progId),
      },
      {
        expected: identifier(association.appId),
        actual: (app: WindowsFileApplication) => identifier(app.appId),
      },
      {
        expected: executable(association.executable),
        actual: (app: WindowsFileApplication) => executable(app.key),
      },
    ];
    for (const comparison of comparisons) {
      if (!comparison.expected) continue;
      const matching = candidates.filter((app) => comparison.actual(app) === comparison.expected);
      if (!matching.length) continue;
      candidates = matching;
      const keys = new Set(matching.map((app) => executable(app.key) || identifier(app.key)));
      if (keys.size === 1) {
        selectedKey = [...keys][0]!;
        break;
      }
    }
  }
  // Processors such as SVG's Edge do not have an exe path, and in the past, only exe would miss tags; ProgID/AppID can identify it.
  // At the same time, the input old mark is discarded; when it cannot be uniquely confirmed, it is better not to mark the default mark, and it is not possible to fall back to the application of the same name or residual UserChoice.
  return applications.map((app) => ({
    ...app,
    isDefault: Boolean(selectedKey && (executable(app.key) || identifier(app.key)) === selectedKey),
  }));
}
