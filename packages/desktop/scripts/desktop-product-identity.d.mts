/**
 * The reason for the handwritten declaration: `desktop-product-identity.mjs` is an ESM module shared by the build script and the main process.
 * The warehouse does not enable allowJs. If this file is missing, TS will treat it as an implicit any, and the main side call point will lose type verification.
 * Reason for merge conflict: This file was stuck in the old interface (identity with artifactSuffix, only single-axis
 * resolveWindowsAppUserModelId), and the implementation has split the "product identity flavor" and "backend environment artifactSuffix" into two axes.
 * Causes main/index.ts to import resolveWindowsAppUserModelIdForFlavor times TS2724.
 * This file must be synchronized when exporting to .mjs.
 */
export type DesktopProductFlavor = "production" | "preview";

export interface PixCodeBrand {
  readonly name: string;
  readonly slug: string;
  readonly bundleId: string;
  readonly tagline: string;
  readonly category: string;
  readonly homepage: string;
  readonly supportEmail: string;
  readonly developerName: string;
  readonly developerLocation: string;
  readonly contactEmail: string;
}

export const pixcodeBrand: PixCodeBrand;

export interface DesktopProductIdentity {
  readonly flavor: DesktopProductFlavor;
  readonly appId: string;
  readonly productName: string;
  readonly linuxExecutableName: string;
  readonly linuxPackageName: string;
  readonly cuaHelperInstallVariant: "preview" | null;
}

export const PIXCODE_PREVIEW_IDENTITY_ENV: "PIXCODE_PREVIEW_IDENTITY";

export function isPreviewIdentityRequested(env?: Record<string, string | undefined>): boolean;
export function resolveDesktopProductFlavor(
  env?: Record<string, string | undefined>,
): DesktopProductFlavor;
export function resolveDesktopProductIdentity(
  env?: Record<string, string | undefined>,
): DesktopProductIdentity;
export function resolveDesktopArtifactSuffix(env?: Record<string, string | undefined>): string;
export function resolveWindowsAppUserModelIdForFlavor(
  flavor: DesktopProductFlavor,
  runtime?: { isPackaged: boolean },
): string;
export function resolveWindowsAppUserModelId(
  env?: Record<string, string | undefined>,
  runtime?: { isPackaged: boolean },
): string;
export const desktopProductIdentities: Readonly<{
  production: DesktopProductIdentity;
  preview: DesktopProductIdentity;
}>;
