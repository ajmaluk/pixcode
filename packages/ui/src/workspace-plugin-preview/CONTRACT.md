# Workspace plugin preview

Responsible for the plug-in thumbnail and selection list at the workspace entrance; obtains data through the existing catalog hook and does not hold another plug-in installation status.

Only enabled and conflict-free plugins can be referenced. Select output canonical plugin mention;Browse the market and use existing navigation events.workspace/session Isolation, sorting and loading state maintain the original logic.

Thumbnails and lists reuse the image size rules of PluginIcon and do not cover the img size; the placeholder icon for missing images is still 16px. The shared image is displayed in its entirety in its original proportions, with the rounded corners cropped by the container.
