# Terminal Profile Succession

PixCode The goal of the built-in terminal is not to maintain a fixed font list, but to inherit, as far as possible, the profile of the user system terminal that is already in effect. Use this way oh-my-zsh, oh-my-posh, Nerd Font, kubectl proxy and custom Kube configuration, the built-in terminal is closer to the user 's direct opening of the system terminal.

## Current coverage

- Operating environment: capture from login shell at service startup PATH, agents,, KUBECONFIG, locale and common tool chain variables merged to follow PixCode Agent/Terminal sub-process environment.
- Font: Use User Visible Override > System Terminal Configuration > when Terminal is created PixCode The sequence resolution font for the fallback font stack. System terminal configuration currently covers Windows Terminal, VS Code, iTerm2, macOS Terminal, Kitty and Alacrity.
- Colour colour: Terminal background colour, default body colour and cursor colour always by PixCode Current app theme control; system terminal process only allows replenishment ANSI Colour palette, constituency, etc. Here. macOS Succession iTerm2 / Terminal profile does not bring in dark background PixCode Light interface does not render the cursor invisible because of the profile cursor and the current background collage, while still retaining the command output colour that is used by the user.
- Settings: General Settings Page provides the " Inheritance System Terminal" switch and " Terminal Font" overlays the input box; Returns automatically when the font is empty.

## Main Modules

- `packages/services/src/runtime-tools/runtimeCommandEnv.ts`: responsible for login of shell environmental inheritance.
- `packages/services/src/terminal/terminalProfile.ts`: Responsible for end font profile testing, internal extension of different end sources through detector registration forms.
- `packages/services/src/terminal/terminalService.ts`: Create PTY , and then return the parsed font file.
- `packages/ui/src/terminal/TerminalSession.tsx`: Apply the returned font and restricted font to xterm.

## Extension

When adding WezTerm or other end source, in `terminalProfile.ts` Add one `TerminalFontDetector` Achieved `detect(env)` And register to `TERMINAL_FONT_DETECTORS`. The main process does not require change.

iTerm2 and macOS Terminal belongs best-effort Detector: Only try to read the machine plist, read failed, format abnormal or return when the field does not exist `null`, continue to try the next detector, without prejudice to terminal start.

macOS Could be read by the profile provider `background` / `foreground` / `cursor` / `cursorAccent`, but the UI merge phase will discard these fields. Because these fields belong to PixCode The underlying readability boundary of the subject of the window should not be covered by a system terminal; Otherwise, there may be dark terminals in light apps, or the cursor and the current background is invisible, and there is no consistency with Windows' current only font inheritance.
