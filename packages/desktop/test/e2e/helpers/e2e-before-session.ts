export interface E2EBeforeSessionSetupOptions {
  cid: string;
  specs: string[];
  configureAgentServerEnv: () => void;
  configureCodingPlanTeamMockForSpecs: (specs: string[]) => Promise<void>;
  recordBeforeSession: (cid: string, specs: string[]) => void;
  resetHome: (specs: string[]) => Promise<void>;
  startCodingPlanTeamMockIfNeeded: (specs: string[]) => Promise<void>;
  startCodingPlanDataPlaneProxyIfNeeded: (specs: string[]) => Promise<void>;
  startCodingPlanUpgradeMockIfNeeded: (specs: string[]) => Promise<void>;
  startUpstreamHttpIfNeeded: (specs: string[]) => Promise<void>;
  startPluginCdnZipFixtureIfNeeded: (specs: string[]) => Promise<void>;
  startOffPeakMockIfNeeded: (specs: string[]) => Promise<void>;
}

export async function runE2EBeforeSessionSetup(options: E2EBeforeSessionSetupOptions) {
  options.recordBeforeSession(options.cid, options.specs);
  // Reason for repair: The log directory of the parallel worker is set by cid in recordBeforeSession; configure it later
  // agent server, the child process can inherit the worker-specific PIXCODE_LOG_DIR and will not write to the shared log file.
  options.configureAgentServerEnv();
  await options.startCodingPlanTeamMockIfNeeded(options.specs);
  // Bug root cause: Coding Plan mock is shared throughout the WDIO run by the launcher process; it is only created
  // Reading configured specs when using the server will cause the OAuth/catalog mode of AUTH-04 to contaminate subsequent specs.
  // Each worker session resets the mode according to its own spec before starting Electron to maintain case isolation.
  await options.configureCodingPlanTeamMockForSpecs(options.specs);
  await options.startUpstreamHttpIfNeeded(options.specs);
  // Mixed batches of ToolSearch cannot turn off account data playback of other workers; the agent is currently
  // Start after the upstream network configuration of the worker is completed to avoid being restored to direct connection by universal replay initialization.
  await options.startCodingPlanDataPlaneProxyIfNeeded(options.specs);
  await options.startCodingPlanUpgradeMockIfNeeded(options.specs);
  await options.startPluginCdnZipFixtureIfNeeded(options.specs);
  await options.startOffPeakMockIfNeeded(options.specs);
  // Reason for fix: HOME deletion, reconstruction and fixture seed are pre-transactions started by Electron session;
  // You must wait for the reset to complete here, otherwise the new Electron will be started with the old HOME during Windows File Lock retry.
  await options.resetHome(options.specs);
}
