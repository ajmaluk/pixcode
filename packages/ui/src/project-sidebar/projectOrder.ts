/** The control terminal display preference does not write the remote position; temporarily invisible entrances retain their original positions. */
export function reconcileProjectOrder(
  saved: readonly string[],
  current: readonly string[],
  upgradeKeys?: ReadonlyMap<string, string>,
): string[] {
  const retained = upgradeKeys?.size
    ? saved.map((key) => {
        try {
          // After upgrading the portal parsing for the first time, the projectId/Host will change; pressing the portal ID to change the key in place will not allow a new project to be appended to the end.
          const identity: unknown = JSON.parse(key);
          return Array.isArray(identity) ? (upgradeKeys.get(identity[1]) ?? key) : key;
        } catch {
          return key;
        }
      })
    : saved;
  // Receivers such as mobile phones do not have prepend callbacks for creating pages; the old logic appends new items to the end.
  // Only unrecorded items are forwarded in directory order, recorded items (including temporarily offline items) retain their manual positions.
  const existing = new Set(retained);
  return [...new Set([...current.filter((key) => !existing.has(key)), ...retained])];
}
export function moveProjectOrder(
  saved: readonly string[],
  section: readonly string[],
  active: string,
  over: string,
): string[] {
  const from = section.indexOf(active),
    to = section.indexOf(over);
  if (from < 0 || to < 0 || from === to) return [...saved];
  const moved = [...section];
  moved.splice(to, 0, moved.splice(from, 1)[0]!);
  const members = new Set(section);
  let index = 0;
  return reconcileProjectOrder(saved, section).map((key) =>
    members.has(key) ? moved[index++]! : key,
  );
}
