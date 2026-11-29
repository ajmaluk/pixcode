/** Selection is only isolated by Host/Project and does not assume workspace identity or path semantics. */
export function projectSelectionId(project: { hostId: string; id: string }): string {
  return JSON.stringify([project.hostId, project.id]);
}
