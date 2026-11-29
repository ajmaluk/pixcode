# Remote Control Bot Channel Entry

The remote control window now carries two types of entry simultaneously:

- Web: Continue to use the current Web connection session, 2D code and copy links.
- Bot Channel: Provides three portals for micro-intelligence, flying books and Telegram, for remote control in long-term or commonly used communication tools.

Click Logic for Bot Channel Card `packages/ui/src/BotsDialog.tsx`:

- If there are robots with a corresponding channel, the first robot with that channel is selected.
- If there is no corresponding robot, create the new robot directly from that channel and enter the robot ' s configuration process.

The entry selection logic is focused on `resolveBotProviderEntry()`, avoid remote control of the bullet window to understand the structure of BotsDialog internal state.
