# Slash Command and the official plugin describe Hanish

## Background

`/` The panel will put PixCode Agent , the visible slash command and enabled skill displays. The description of the built-in commmand comes from protocol command forms, with the official plugins command, skill and MCP Tool description from the plugin's own metadata versus MCP Servicer registration information.

## Objective

- Chinese UI, built-in `/compact`,`/goal` The description must be in Chinese.
- Official plug-in attached `description` It must be Chinese.
- The official plug-in attached skill front matter `description` It must be Chinese.
- Official plugin attached. MCP tool `title`,`description` and parameters `describe(...)` It must be in Chinese and avoid the continued appearance of English notes in the list of tools.

## Boundary

- The original descriptions of user-defined comand, user/working area skill, third-party plugins are not translated automatically and continue to display the texts provided by the author.
- The built-in commmand retains compatible fields of the protocol layer; The UI display is described by the current locale overstretching the stable built-in command.
- No official plugin currently available per-locale manifest/frontmatter The protocol, therefore, the presentation of official resources is written directly in Chinese.

## Receiving and Inspection

- Chinese `/` Panel `/compact` and `/goal` Do not display any more English descriptions.
- Official plugin. `android-dev`,`ios-dev`,`control-browser`,`docx`,`pdf`,`skill-creator` Skills are described as Chinese.
- Official plugins `android-dev`,`ios-dev` This post is part of our special coverage of the World Cup.
- Android Emulator and iOS Simulator MCP The title, description, parameter description of the tool is Chinese.
