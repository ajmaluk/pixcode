# Default Theme

## Current Policy

- Apply initial startup and not locally `pixcode-theme` Default theme for persistent value `dark`.
- Once the user has taken the initiative to switch the theme, the local saving value is given priority and will not be covered by the default value.

## Achieved position

- Zustand store default: `packages/ui/src/store/index.ts`
- Old `useTheme()` Hook bottom value: `packages/ui/src/useTheme.ts`
