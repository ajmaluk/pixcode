# Bugfix 06: Provider only reads the field lock prompt

> State: Finished

## The Problem

The built-in Provider's Base URL and API format are displayed in the Official Config, but the settings page uses the same visual structure as the regular input box. Although the field cannot be focused or edited, users cannot directly judge it to be read-only when browsing, and it is easy to interpret the click-only field as a control failure.

## Targeted behavior

- The base URL and the API format continue to show the real Effective Provider Config;
- Only read the field to maintain the background, borders, characters and height of the normal input box, without adding disable transparency or additional cards;
- Each read-only field is fixed to the right to display the lock icon, expressing clearly the current field cannot be edited;
- The lock icon provides a localized unobstructed name and cannot rely solely on visual graphics to communicate the state;
- Long Base URLs can continue in alternate rows, with text taking up the remaining space, and locking icons not being squeezed;
- The Provider, API Key, Model configuration, Save and Overlay semantics are all the same.

## Rooting and Restoring Borders

The root is that the read-only branch of `ProviderConnectionSection` only reproduces the surface of the input box, without providing a read-only state visual cue. Fixed only adds a unified read-only field component and lock icon in the display branch, without modifying the Provider Config,Registry or permission judgment.

## Acceptance

- A lock icon is displayed in the base URL and API formats of a regular Built-in Provider;
- The lock icon has a name accessible in both Chinese and English environments;
- The edit Provider still uses the original Input/Select and does not display a lock icon;
- Desktop, Web, narrow layout and all themes remain available;
- UI-oriented test, typecheck, lint, format check and `git diff --check` are passed.

## Implementing the results

- The single-layer read-only field appearance of the `ProviderConnectionSection` is unified by the read-only branch, with the base URL and the visible API format displaying the `LockKeyholeIcon` fixed to the right;
- The text uses `min-w-0 + flex-1 + break-all` to occupy the remaining width, the lock icon to keep `shrink-0`, and the long URLs will not cover or squeeze out the state prompt;
- In English, the name of the language is given as 'field' (read only) and 'field' (read only) (read only) without distinction.
- The editable branch still uses the original `Input` and `ProviderApiFormatSelect`, without changing save, overlay or Registry;
- Provider/Model UI-oriented test 36 passed, root `pnpm typecheck` passed, root `pnpm lint` passed (0 error, 34 already has a warning), file format check modified and `git diff --check` passed.
