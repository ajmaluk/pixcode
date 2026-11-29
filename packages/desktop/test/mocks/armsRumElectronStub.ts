/** Vitest uses: replace @arms/rum-electron to avoid loading real electron (CJS named export fails under ESM) */
function noop(): void {}

const armsRumElectronStub = {
  init: async () => {},
  sendCustom: noop,
  sendEvent: noop,
  setConfig: noop,
  getConfig: () => ({}),
  instrumentTRPC: <T>(t: T) => t,
};

export default armsRumElectronStub;
