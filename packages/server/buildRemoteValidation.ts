export interface RemoteServerBundleValidationInput {
  bundledInputs: string[];
  source: string;
}

// keyring loads native modules per target platform and must not be expanded into all platforms' .node files by esbuild.
export const REMOTE_SERVER_NATIVE_EXTERNALS = ["@napi-rs/keyring"];

const unresolvedUndiciRuntimeImportPattern = /\b(?:require|import)\d*\(["']undici["']\)/;

export function validateRemoteServerBundle({ source }: RemoteServerBundleValidationInput): void {
  const hasUnresolvedUndiciRuntimeImport = unresolvedUndiciRuntimeImportPattern.test(source);

  if (hasUnresolvedUndiciRuntimeImport) {
    // remote deploy only uploads a single pixcode-server.cjs to ~/.pixcode/server/.
    // Only a leftover bare undici runtime import in the bundle indicates remote node_modules dependency;
    // if current code does not use undici, do not treat "no dependency" as "not inlined".
    throw new Error(
      'Remote server bundle must inline undici. Found unresolved runtime dependency "undici".',
    );
  }
}
