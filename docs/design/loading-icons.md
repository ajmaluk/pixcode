# Loading icons

Lucide loading icons in the UI uniformly import `LoaderCircle` from `lucide-react`; both direct rendering and the status-icon mapping use this name, and `LoaderIcon`, `Loader2`, `Loader2Icon`, and `LoaderCircleIcon` are no longer used.

The shared `Spinner` keeps its existing interface, `role="status"`, internationalized loading text, and className merging approach, and uses `LoaderCircle` internally. Callers do not need to change components.

This change unifies only the graphic and the import name. Each location's size, stroke, semantic color, opacity, rotation animation, reduced-motion setting, and display conditions are retained. Existing non-rotating status icons remain as they are. Custom working animations are not Lucide loading icons and are outside this replacement's scope.

Desktop and phone Web use the same graphic; PixCode Light / PixCode Dark keep the existing theme colors. No platform branching or new loading state may be introduced.

## Acceptance

- The source no longer references the legacy names above; `Loader2` was already an alias of the ring icon, so its replacement does not change appearance.
- The shared `Spinner` renders `.lucide-loader-circle`, keeping its accessible name, size, and rotation.
- Reuse SPT06 in `packages/ui/test/browser/manual-review/pending/new-task-rendering.test.mjs` to check the sidebar loading state at desktop/phone widths and in light/dark themes: the ring shows and rotates at runtime and disappears on completion.
- Related tests use the `.lucide-loader-circle` selector. Browser-fixture validation is not equivalent to real phone transport or multi-OS whole-device acceptance.
