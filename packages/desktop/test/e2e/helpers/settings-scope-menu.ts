/**
 * Setup page Scope menu E2E operation.
 *
 * The first layer only lists the "User" and "Project" entries by device, and the projects are in the "Project" submenu of each device.
 * (docs/issues/data-sync/19-scope-menu-project-submenu.md). Use case by stable scope key
 * Select the option to not infer attribution by display copy or location.
 */

const PROJECTS_TRIGGER = '[data-scope-projects-trigger="true"]';

/**
 * Click key in the opened Scope menu. When there is no such option on the first level, the "Project" of the next device will be opened in each round.
 * Find the submenu again; the content of the submenu is not rendered until the next frame after it is opened, so press polling to advance.
 */
export async function clickOpenScopeMenuOption(
  key: string,
  options: { timeout?: number; timeoutMsg?: string } = {},
): Promise<void> {
  let attempt = 0;
  await browser.waitUntil(
    () =>
      browser.execute(
        (expected, index, projectsTrigger) => {
          const option = Array.from(
            document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
          ).find((item) => item.dataset.pluginScopeKey === expected);
          if (option) {
            option.click();
            return true;
          }
          const triggers = Array.from(document.querySelectorAll<HTMLElement>(projectsTrigger));
          triggers[index % Math.max(triggers.length, 1)]?.click();
          return false;
        },
        key,
        attempt++,
        PROJECTS_TRIGGER,
      ),
    {
      timeout: options.timeout ?? 15_000,
      timeoutMsg: options.timeoutMsg ?? `Scope menu did not show ${key}`,
    },
  );
}

/**
 * Open the "Project" submenu of a certain device in the opened menu ("local" for the local machine and device id for the remote machine).
 * The submenu will be closed when it loses focus, and only one device item is visible at the same time.
 */
export async function openScopeProjectSubmenu(device: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        (projectsTrigger, expectedDevice) => {
          const trigger = Array.from(document.querySelectorAll<HTMLElement>(projectsTrigger)).find(
            (item) => item.dataset.scopeDevice === expectedDevice,
          );
          if (!trigger) return false;
          if (trigger.dataset.state !== "open") trigger.click();
          return trigger.dataset.state === "open";
        },
        PROJECTS_TRIGGER,
        device,
      ),
    { timeout: 15_000, timeoutMsg: `Scope menu did not open the project submenu for ${device}` },
  );
}

/** Read all options of the opened menu: "User" on the first level plus items in the "Projects" submenu of each device. */
export async function readOpenScopeMenuOptions(): Promise<Array<{ key: string; text: string }>> {
  const collect = () =>
    browser.execute(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')).map((item) => ({
        key: item.dataset.pluginScopeKey ?? "",
        text: item.innerText.trim(),
      })),
    );
  const options = new Map<string, { key: string; text: string }>();
  for (const option of await collect()) options.set(option.key, option);
  const devices = await browser.execute(
    (projectsTrigger) =>
      Array.from(document.querySelectorAll<HTMLElement>(projectsTrigger)).map(
        (trigger) => trigger.dataset.scopeDevice ?? "",
      ),
    PROJECTS_TRIGGER,
  );
  for (const device of devices) {
    await openScopeProjectSubmenu(device);
    for (const option of await collect()) options.set(option.key, option);
  }
  return [...options.values()];
}
