import { createMobileUnreadScenario } from "#e2e/helpers/web-remote-unread-scenario";

describe("E2E_MRO03: Actual web view and desktop only unread writer", () => {
  const scenario = createMobileUnreadScenario();
  after(scenario.cleanup);
  it(
    "MRO03 local: foreground completion on wide/narrow screens does not mark unread; revisiting after leaving or disconnecting clears it; Web first-send promotion is viewed immediately",
    scenario.local,
  );
  it(
    "MRO03 background: completion writes unread while native Chrome is actually hidden, and the real Reporter clears it once visible",
    scenario.background,
  );
});
