# Remote device setting page symbols smaller than other settings

Status: ready-for-human

belong to:[01 Dispensary records](01-ticket-triage.md). Worksheets: ZCT-2112858863014739968. Line number by `v3.16.2` Yes.

## phenomena

Windows user feedback: "How is the word in the remote device so small?"The page title in the screenshot is about 30px (equivalent to default) `--ui-font-size: 14px` Down `text-ui-settings-title-lg`) indicates that the user uses the default character and 100% scaling; The text and description are clearly smaller than the other settings.

## Confirmed (code)

| Elements         | Remote Device Pages `packages/ui/src/settings/SourceServerManagementPanel.tsx`) | Share `SettingsRow`(`settings/SettingsPageParts.tsx`) |
| ---------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Page description | `:715` `text-ui-sm`(12px)                                                       | —                                                     |
| Group Titles     | `:1632` `text-ui-base`(14px)                                                    | —                                                     |
| Line Title       | `:1640` `text-ui-sm`(12px)                                                      | `:133` `text-ui-base font-medium`(14px)               |
| Line description | `:1645` `text-ui-xs`(10px)                                                      | `:135` `text-ui-base`(14px)                           |
| Empty Status     | `:1675` `text-ui-sm`(12px)                                                      | —                                                     |

- Document `text-ui-xs` 16 places, `text-ui-sm` 16 places, `text-ui-base` 5 places; Set another panel in the directory to `text-ui-base` Lord.
- DESIGN.md:`text-ui-base` For the body, main UI text and section headings; `text-ui-sm` For supporting statements; `text-ui-xs` Only for shortcuts, logos, counting and weak metadata. Line description `text-ui-xs` Deviating from role syntax.
- Source:`749d0325b9`(2026-08-23, aligned with the prototype audit R3 remote interface) introduced compact fonts, followed by only colour changes. Not 3.16.2 Return.

## We need confirmation.

Whether the compact layout of the remote device page is intended to be retained. If not, press. DESIGN.md Role alignment: line title, page description, empty status change `text-ui-base`; Line description change `text-ui-sm` Or with `SettingsRow` (a) Consistency;`text-ui-xs` Only for the logo/counting category elements. Change only class, not structure.

## 3.16.3 Status

`v3.16.2..HEAD` No change to the document. Not repaired.

## Authentication requirements

(a) Pure visual adjustment: desktop and narrow screen, deep-seated themes, 14/16px interface id visual authentication; Synchronize remote device card-related E2E The assertion (if any).
