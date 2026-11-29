# Welcome Screen Provider Region Tags

The Welcome Screen OAuth provider entries display both Z.AI and account provider when not logged in. To help users distinguish the service regions of the two entries, fixed region tags are displayed after the button copy:

- Z.AI: `Global`
- account provider: `CN`

Tag copy must go through `packages/ui/src/i18n/locales/*`, and components only retain the mapping from provider id to message id. Tags only express entry region differences and do not participate in OAuth provider selection, ordering, availability, or provider family domain judgments. Size uses a compact pill: `h-5 px-2 text-ui-xs`.

OAuth provider buttons use `Button variant="default"`, with background from `bg-primary`. Under the PixCode theme, light is `#000000` and dark is `#ffffff`, with text using `text-primary-foreground` respectively. Region tags serve as subordinate information inside the button and no longer use the Coding Plan independent gradient badge; styling should follow the button foreground color, using `border-primary-foreground/30 text-primary-foreground/60`, ensuring it is only a weak emphasis in both light and dark themes.
