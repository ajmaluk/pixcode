# Windows computer control settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Windows desktop settings page show the "Computer Control" partition and only provide the official `pixcode-cua` plugin master switch shared with macOS.

**Architecture:** The settings page configuration is changed to be generated according to the explicit `isMacDesktop` / `isWindowsDesktop` props to avoid the web side relying on user agent to accidentally expose the desktop capabilities. `ComputerUseSection` preserves the shared plug-in switching process while separating native Windows "switching capabilities" from macOS-only permissions, helpers, and additional settings capabilities.

**Tech Stack:** React 19, TypeScript, Zustand, Vitest, Testing Library, Tailwind CSS

## Global Constraints

- Windows and macOS must reuse the `PIXCODE_CUA_OFFICIAL_PLUGIN_ID`, plug-in store and `setEnabled` processes.
- Windows only displays the main switch and does not display picture-in-picture, background mode, Helper status or authorization-related content.
- The existing complete settings and permission capability judgments of macOS remain unchanged.
- Linux, ordinary Web, mobile phone remote control and remote workspace do not enable this local setting capability.
- The UI continues to reuse `SettingsGroupCard`, `SettingsRow`, `Switch` and existing international copywriting.
- No new protocols, setting fields, runtime, local host or remote control status are added.
- Write tests before implementing all code and confirm that the tests fail as expected.
- `pnpm typecheck` and `pnpm lint` must be executed before completion.

---

## File Structure

- Modify: `packages/ui/src/settings/settingsPageConfig.ts` — Generate visible partitions according to desktop platforms and parse the visible navigation points of the platforms.
- Modify: `packages/ui/src/settingsPageHelpers.tsx` — Re-export platform configuration functions to the settings page.
- Modify: `packages/ui/src/SettingsPage.tsx` — Use platform configuration, protect initial drop and navigation intent, and pass Windows markup to the computer control partition.
- Modify: `packages/ui/test/settingsPageConfig.test.ts` — Covers macOS, Windows, non-desktop partitions and invisible fallback.
- Modify: `packages/ui/test/settingsPageIntegratedTerminalShell.test.ts` — Let the existing SettingsPage test mock provide a new configuration function interface.
- Modify: `packages/ui/src/settings/ComputerUseSection.tsx` - Windows reuse master switch, macOS exclusive additional settings and permission side effects.
- Create: `packages/ui/test/computerUseWindowsSettings.test.ts` — Rendering level verification Windows only has a main switch and calls the shared plug-in start and stop process.

---

### Task 1: Platform-aware settings partition configuration

**Files:**

- Modify: `packages/ui/test/settingsPageConfig.test.ts`
- Modify: `packages/ui/src/settings/settingsPageConfig.ts`

**Interfaces:**

- Produces: `createSettingsPageConfig(options: { isMacDesktop?: boolean; isWindowsDesktop?: boolean })`
- Produces: `resolveSettingsSectionForPlatform(section, visibleSections, fallbackSection?)`
- Returns: `{ settingsSections, settingsSectionGroups }`

- [ ] **Step 1: Write platform configuration and fail test for fallback**

In `packages/ui/test/settingsPageConfig.test.ts` change to read the configuration through the factory and add the following assertion:

```ts
it.each([
  ["macOS", { isMacDesktop: true }, true],
  ["Windows", { isWindowsDesktop: true }, true],
  ["Web/Linux", {}, false],
] as const)(
  "%s's computer control entry conforms to the desktop platform boundary",
  async (_name, options, expected) => {
    const { createSettingsPageConfig } = await loadSettingsPageConfig("test");
    const { settingsSections } = createSettingsPageConfig(options);

    expect(settingsSections.some((section) => section.id === "computerUse")).toBe(expected);
  },
);

it("Invisible computer control point returns to general", async () => {
  const { createSettingsPageConfig, resolveSettingsSectionForPlatform } =
    await loadSettingsPageConfig("test");
  const { settingsSections } = createSettingsPageConfig({});

  expect(resolveSettingsSectionForPlatform("computerUse", settingsSections, "general")).toBe(
    "general",
  );
});
```

Synchronously change the existing sequence test to call `createSettingsPageConfig({})`, and its non-desktop expected sequence remains without
`computerUse`.

- [ ] **Step 2: Run the test and confirm the red light**

Run:

```powershell
pnpm exec vitest run packages/ui/test/settingsPageConfig.test.ts
```

Expected: FAIL, prompting that `createSettingsPageConfig` or `resolveSettingsSectionForPlatform` has not been exported.

- [ ] **Step 3: Implement the smallest platform configuration factory**

Delete the `IS_MACOS_DESKTOP` dependency in `packages/ui/src/settings/settingsPageConfig.ts` and implement:

```ts
export interface SettingsPageConfigOptions {
  isMacDesktop?: boolean;
  isWindowsDesktop?: boolean;
}

export function createSettingsPageConfig({
  isMacDesktop = false,
  isWindowsDesktop = false,
}: SettingsPageConfigOptions = {}) {
  const showComputerUse = isMacDesktop || isWindowsDesktop;
  const settingsSections = BASE_SETTINGS_SECTIONS.filter((section) => {
    if (section.id === "computerUse" && !showComputerUse) return false;
    return isSettingsSectionEnabled(section.id);
  });
  const settingsSectionGroups = BASE_SETTINGS_SECTION_GROUPS.map((group) => ({
    ...group,
    sections: settingsSections.filter((section) => section.groupId === group.id),
  })).filter((group) => group.sections.length > 0);

  return { settingsSectionGroups, settingsSections };
}

export function resolveSettingsSectionForPlatform(
  section: SettingsSectionId,
  visibleSections: ReadonlyArray<Pick<SettingsSectionDefinition, "id">>,
  fallbackSection: SettingsSectionId = "general",
): SettingsSectionId {
  if (visibleSections.some((candidate) => candidate.id === section)) return section;
  if (visibleSections.some((candidate) => candidate.id === fallbackSection)) {
    return fallbackSection;
  }
  return visibleSections[0]?.id ?? "general";
}
```

- [ ] **Step 4: Run configuration test and confirm green light**

Run:

```powershell
pnpm exec vitest run packages/ui/test/settingsPageConfig.test.ts
```

Expected: PASS, all setting sequence, platform entry and fallback assertions pass.

---

### Task 2: SettingsPage uses platform configuration and secure routing

**Files:**

- Modify: `packages/ui/src/settingsPageHelpers.tsx`
- Modify: `packages/ui/src/SettingsPage.tsx`
- Modify: `packages/ui/test/settingsPageIntegratedTerminalShell.test.ts`
- Test: `packages/ui/test/settingsPageConfig.test.ts`

**Interfaces:**

- Consumes: `createSettingsPageConfig` and `resolveSettingsSectionForPlatform` of Task 1
- Produces: SettingsPage The only `settingsSections` / `settingsSectionGroups` of the current platform
- Produces: `ComputerUseSection.isWindowsDesktop`

- [ ] **Step 1: Extend the existing SettingsPage test mock and expose the new interface gap first**

Put `packages/ui/test/settingsPageIntegratedTerminalShell.test.ts`
The `settingsPageHelpers.js` mock instead returns a fixed configuration factory:

```ts
const settingsSections = [
  {
    id: "general",
    titleId: "settings.general",
    navLabelId: "settings.general",
    icon: () => null,
  },
];
const settingsSectionGroups = [
  {
    id: "basics",
    titleId: "settings.general",
    sections: settingsSections,
  },
];

vi.mock("../src/settingsPageHelpers.js", () => ({
  createSettingsPageConfig: () => ({ settingsSectionGroups, settingsSections }),
  resolveSettingsSectionForPlatform: (section: string) => section,
  GeneralSectionContent: (props: Record<string, unknown>) => {
    generalSectionCapture.props = props;
    return createElement("div", null, "general");
  },
  GeneralSectionHeader: () => null,
}));
```

Run the test when the real `settingsPageHelpers.tsx` has not re-exported the new interface, confirm that SettingsPage is tested before switching interfaces
The environment can still explicitly expose export mismatches.

- [ ] **Step 2: Re-export platform configuration functions in the helper layer**

In `packages/ui/src/settingsPageHelpers.tsx` change to:

```ts
import {
  createSettingsPageConfig,
  resolveSettingsSectionForPlatform,
  type SettingsSectionId,
} from "@/settings/settingsPageConfig.js";

export type { SettingsSectionId };
export { createSettingsPageConfig, resolveSettingsSectionForPlatform };
```

- [ ] **Step 3: SettingsPage generates the current platform configuration and protects the initial landing point**

Generate configuration at the beginning of the component in `packages/ui/src/SettingsPage.tsx`:

```ts
const { settingsSectionGroups, settingsSections } = useMemo(
  () =>
    createSettingsPageConfig({
      isMacDesktop: Boolean(isMacDesktop),
      isWindowsDesktop: Boolean(isWindowsDesktop),
    }),
  [isMacDesktop, isWindowsDesktop],
);
```

Resolved via platform visibility when initializing `activeSection`:

```ts
const [activeSection, setActiveSection] = useState<SettingsSectionId>(() => {
  const initialSection = resolveSettingsSectionForPlatform(
    consumeInitialSettingsSection("general"),
    settingsSections,
    "general",
  );
  writeLastSettingsSectionPreference(initialSection);
  return initialSection;
});
```

Update the navigation callback to ensure that the runtime intent cannot jump to invisible pages:

```ts
const setActiveSettingsSection = useCallback(
  (section: SettingsSectionId, fallbackSection: SettingsSectionId = activeSection) => {
    const globallyResolved = resolveSettingsSection(section, fallbackSection);
    const resolvedSection = resolveSettingsSectionForPlatform(
      globallyResolved,
      settingsSections,
      fallbackSection,
    );
    setActiveSection(resolvedSection);
    writeLastSettingsSectionPreference(resolvedSection);
  },
  [activeSection, settingsSections],
);
```

Change the sidebar and active meta to use `settingsSectionGroups` and `settingsSections` respectively, and pass them to the component:

```tsx
<ComputerUseSection
  isWindowsDesktop={Boolean(isWindowsDesktop)}
  workspacePath={activeWorkspacePath}
  workspaceIdentity={activeWorkspaceIdentity}
  remoteSessionId={activeWorkspaceTab?.remoteSessionId}
  remoteTarget={activeWorkspaceTab?.remoteTarget}
  localWorkspacePath={activeWorkspaceTab?.localWorkspacePath}
/>
```

- [ ] **Step 4: Run SettingsPage related tests**

Run:

```powershell
pnpm exec vitest run packages/ui/test/settingsPageConfig.test.ts packages/ui/test/settingsPageIntegratedTerminalShell.test.ts
```

Expected: PASS; platform configuration sequence, invisible fallback, and existing Windows terminal setup tests all passed.

---

### Task 3: Windows only renders the shared master switch

**Files:**

- Create: `packages/ui/test/computerUseWindowsSettings.test.ts`
- Modify: `packages/ui/src/settings/ComputerUseSection.tsx`

**Interfaces:**

- Consumes: `ComputerUseSectionProps.isWindowsDesktop?: boolean`
- Consumes: `PIXCODE_CUA_OFFICIAL_PLUGIN_ID`
- Preserves: `usePluginManagementStore.setEnabled(pluginId, next, pluginManagementService)`

- [ ] **Step 1: Write failing tests for Windows rendering and switching behavior**

Create new `packages/ui/test/computerUseWindowsSettings.test.ts`, mock platform, service, permission hook and settings
hooks, internationalization and plugin store. The core use cases are:

```tsx
it("Windows only displays the shared master switch", () => {
  render(
    <ComputerUseSection
      isWindowsDesktop
      workspacePath="C:\\workspace"
      workspaceIdentity="local-workspace"
    />,
  );

  expect(screen.getByText("settings.computerUse.toggleLabel")).toBeTruthy();
  expect(screen.queryByText("settings.computerUse.pipModeLabel")).toBeNull();
  expect(screen.queryByText("settings.computerUse.backgroundModeLabel")).toBeNull();
  expect(screen.queryByText("settings.computerUse.helperLabel")).toBeNull();
  expect(screen.queryByText("cuaPermission.perm.accessibility")).toBeNull();
  expect(screen.queryByText("cuaPermission.perm.screenRecording")).toBeNull();
});

it("Windows master switch reuses official pixcode-cua startup and shutdown process", async () => {
  render(
    <ComputerUseSection
      isWindowsDesktop
      workspacePath="C:\\workspace"
      workspaceIdentity="local-workspace"
    />,
  );

  fireEvent.click(screen.getByRole("switch", { name: "settings.computerUse.toggleLabel" }));

  await waitFor(() => {
    expect(setEnabled).toHaveBeenCalledWith(
      PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
      false,
      pluginManagementService,
    );
  });
});
```

Added macOS regression use case to confirm that PiP, background mode and two permission lines are still rendered when the plugin is enabled.

- [ ] **Step 2: Run new test and confirm red light**

Run:

```powershell
pnpm exec vitest run packages/ui/test/computerUseWindowsSettings.test.ts
```

Expected: FAIL; the current component does not have the `isWindowsDesktop` capability and will be entirely hidden by macOS-only access control.

- [ ] **Step 3: Split native platform capabilities and render minimal Windows UI**

In `ComputerUseSectionProps` add:

```ts
isWindowsDesktop?: boolean;
```

Split platform boundaries in components:

```ts
const isLocalWorkspace =
  !remoteSessionId &&
  !remoteTarget &&
  !(workspaceIdentity?.trim() && isRemoteWorkspaceIdentity(workspaceIdentity.trim()));
const supportsLocalMacWorkspace =
  !isWindowsDesktop && supportsLocalMacCuaPermissionOnboarding(platform) && isLocalWorkspace;
const supportsLocalWindowsWorkspace = Boolean(isWindowsDesktop) && isLocalWorkspace;
const supportsComputerUseSettings = supportsLocalMacWorkspace || supportsLocalWindowsWorkspace;
const path = supportsLocalMacWorkspace ? (localWorkspacePath ?? workspacePath) : null;
```

The plug-in initialization effect uses `supportsComputerUseSettings` instead, and the component also uses the same variable to return access control. Add to main switch
Already have copy as accessible name:

```tsx
<Switch
  aria-label={intl.formatMessage({ id: "settings.computerUse.toggleLabel" })}
  checked={cuaEnabled}
  disabled={cuaToggling || !workspacePath}
  onCheckedChange={(checked) => void onTogglePlugin(checked)}
/>
```

macOS add-ons only render under the following conditions:

```tsx
{
  cuaEnabled && supportsLocalMacWorkspace ? (
    <>{/* Retain existing PiP, background mode, Helper and permission content */}</>
  ) : null;
}
```

After the plug-in switch is successful, the permissions and Helper display status are only refreshed when `supportsLocalMacWorkspace` is used; Windows only relies on
Shared plugin store confirms new status.

- [ ] **Step 4: Run new test and confirm green light**

Run:

```powershell
pnpm exec vitest run packages/ui/test/computerUseWindowsSettings.test.ts
```

Expected: PASS; Windows only has the main switch, the sharing start and stop calls are correct, and macOS additional settings still exist.

---

### Task 4: Regression verification, review and submission

**Files:**

- Verify: `docs/superpowers/specs/2026-08-06-windows-computer-use-settings-design.md`
- Verify: All code and test files for Task 1–3

**Interfaces:**

- Consumes: results of all previous tasks
- Produces: A Conventional Commit through the warehouse access control

- [ ] **Step 1: Run focused regression tests**

Run:

```powershell
pnpm exec vitest run packages/ui/test/settingsPageConfig.test.ts packages/ui/test/settingsPageIntegratedTerminalShell.test.ts packages/ui/test/computerUseWindowsSettings.test.ts packages/ui/test/computerUseNoAutoPermissionModal.test.ts
```

Expected: PASS, zero failures in four test files.

- [ ] **Step 2: Run affected tests**

Run:

```powershell
pnpm test:unit:affected
```

Expected: PASS; if it is found that a branch unrelated to this change has failed, record the test name and evidence, and do not ignore the failure related to this change.

- [ ] **Step 3: Perform mandatory type and static checking**

Run:

```powershell
pnpm typecheck
pnpm lint
```

Expected: Both commands complete with exit code 0.

- [ ] **Step 4: Check diff, platform boundaries and document consistency**

Run:

```powershell
git diff --check
git diff --stat
git status --short
```

Confirm item by item: Windows only has the main sharing switch; macOS additional settings are retained; the non-desktop side does not display the entrance; remote workspace
Still rejected; no protocol, runtime or remote control status modified.

- [ ] **Step 5: Request a code review and fix Critical/Important issues**

The scope of the review ranges from the baseline after the design spec is submitted to the current working tree, focusing on checking whether the platform configuration will allow the Web end to accidentally expose the entrance,
Whether Windows triggers macOS permission side effects, and whether plug-in startup and shutdown still use the official plug-in id.

- [ ] **Step 6: Submit implementation**

```powershell
git add -- packages/ui/src/settings/settingsPageConfig.ts packages/ui/src/settingsPageHelpers.tsx packages/ui/src/SettingsPage.tsx packages/ui/src/settings/ComputerUseSection.tsx packages/ui/test/settingsPageConfig.test.ts packages/ui/test/settingsPageIntegratedTerminalShell.test.ts packages/ui/test/computerUseWindowsSettings.test.ts docs/superpowers/plans/2026-08-06-windows-computer-use-settings.md
git commit -m "feat(cua): add Windows computer control setting"
```

Expected: Conventional Commit was created successfully and does not contain `.pnpm-store/`, `.tmp/` or other extraneous files.
