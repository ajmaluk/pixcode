# Image Preview Pointer Interaction Constraints

## Problem

The desktop full-screen image preview uses a modal Dialog. When the Dialog opens, it sets the page root interaction layer to `pointer-events: none`, the Electron top area may simultaneously participate in window drag hit-testing, and the image viewport also captures the pointer while dragging. If the preview does not explicitly restore pointer hit-testing, exit the drag region, or leaves pointer capture behind after dragging ends, operations such as download and close in the top-right corner will show no mouse hover or click feedback.

## Interaction Boundaries

```text
Electron native mouse events
        │
        ▼
Image preview Dialog (pointer-events-auto + app-region:no-drag)
        │
        ├── Top operation buttons (must not be captured by the image viewport)
        ├── Previous / Next
        ├── Image drag and zoom (released on pointerup/cancel/lostcapture)
        └── Bottom zoom buttons
```

- The preview Dialog must explicitly use `pointer-events-auto` and `[app-region:no-drag]`.
- All clickable buttons must keep their existing hover visuals, and styles must not be changed because of the interaction fix.
- Image dragging is handled only by the preview viewport and must not cover the hit areas of overlay buttons.
- The image viewport must clean up drag state on `pointerup`, `pointercancel`, and `lostpointercapture`; when the preview is reset, any pointer capture that still exists must be actively released.
- The top-right operation area located within the Electron title bar range must uniformly declare `[app-region:no-drag]` and wrap both the download and close buttons together, avoiding two adjacent operations forming a discontinuous native hit area.
- macOS desktop uses `titleBarStyle: hidden`, and its native title bar hit-testing cannot be offset by CSS `no-drag` alone; the top-right operation area must be placed entirely below the title bar. Web, mobile, Windows, and Linux use their own layouts and do not inherit the macOS safe spacing.
- Desktop and Web share this interaction boundary; Electron-specific properties should have no side effects on Web.
