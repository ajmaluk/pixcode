// Output the screen geometry of the "System Settings" main window for CUA permission floating window adsorption and positioning.
//
// Why this independent binary is needed: Adsorption only requires one data - the bounds of the system settings window. The correct API to get it is
// CGWindowListCopyWindowInfo, which does not require any TCC permissions (Screen is only required to get the window image)
// Recording). This is the premise for the entire solution to be established: when the authorized boot is running, there is no accessibility/screen recording permission.
// There is no binding for this API on the Electron side, and other methods are not available - osascript + System Events require auxiliary functions
// Permissions (deadlock), desktopCapturer only gives window names but not bounds, FFIs like koffi are native addons themselves
// Requires electron-rebuild. So use a less than 100KB, bundle-less command line program.
//
// Resident design: output one line of JSON every interval. The parent process only spawns once and reads stdout - one process per frame.
// The overhead (~10ms × 7 times per second) is completely unacceptable.
//
// Usage: pixcode-window-bounds [intervalMs] default 150ms

import CoreGraphics
import Foundation

let intervalMs = UInt32(CommandLine.arguments.dropFirst().first.flatMap { UInt32($0) } ?? 150)
// System settings have different process names under different macOS versions/languages; 13+ is "System Settings", earlier is
// "System Preferences", the Chinese system is the localized name.
let settingsOwners = ["System Settings", "System Preferences", "System settings", "System settings"]

// Line buffering: The parent process reads line by line. The default full buffering will cause the data to be stuck in the stdio buffer until 4KB is filled.
setvbuf(stdout, nil, _IOLBF, 0)

while true {
    var windows: [[String: Any]] = []

    if let list = CGWindowListCopyWindowInfo(
        [.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID
    ) as? [[String: Any]] {
        for window in list {
            guard let owner = window[kCGWindowOwnerName as String] as? String,
                settingsOwners.contains(where: { owner.contains($0) }),
                let boundsDict = window[kCGWindowBounds as String] as? [String: Any],
                let rect = CGRect(dictionaryRepresentation: boundsDict as CFDictionary)
            else { continue }

            windows.append([
                "x": rect.origin.x,
                "y": rect.origin.y,
                "w": rect.size.width,
                "h": rect.size.height,
                // The consumer only recognizes layer 0 (ordinary window). The settings page will also bring up the auxiliary layer with layer > 0
                // (tooltips, popup selectors), snapping to them will throw the panel into the corner of the screen.
                "layer": window[kCGWindowLayer as String] as? Int ?? -1,
            ])
        }
    }

    // Empty array is output even if there is no matching window: the parent process knows from this that "the settings page has been closed" rather than "the detection failed".
    if let data = try? JSONSerialization.data(withJSONObject: windows),
        let line = String(data: data, encoding: .utf8)
    {
        print(line)
    }

    usleep(intervalMs * 1000)
}
