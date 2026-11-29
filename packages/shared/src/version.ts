// Injected by each bundler via define to avoid cross-bundler compatibility issues with runtime JSON imports.
// In non-build environments (such as mocha for e2e tests), define does not exist;
// use typeof check + fallback to avoid ReferenceError.
declare const __PIXCODE_VERSION__: string;
declare const __PIXCODE_COMMIT__: string;
declare const __PIXCODE_BUILD_TIME__: string;

export const PIXCODE_VERSION: string =
  typeof __PIXCODE_VERSION__ !== "undefined" ? __PIXCODE_VERSION__ : "0.0.0-dev";
export const PIXCODE_COMMIT: string =
  typeof __PIXCODE_COMMIT__ !== "undefined" ? __PIXCODE_COMMIT__ : "unknown";
export const PIXCODE_BUILD_TIME: string =
  typeof __PIXCODE_BUILD_TIME__ !== "undefined" ? __PIXCODE_BUILD_TIME__ : "unknown";
