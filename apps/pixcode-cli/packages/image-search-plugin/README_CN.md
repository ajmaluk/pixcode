# PixCode image search plug-in

[English](./README.md)

This plug-in registers the local PixCode `image_search` MCP service (stdio), allowing the Agent to retrieve open licensed illustrations and reference images when creating documents, presentations, posters or web pages.

## Contains components

- MCP service `image_search` (stdio), namespace `plugin:image-search:image_search`.

## Prerequisites for use

- Wikimedia Commons (`commons.wikimedia.org`) and Openverse (`api.openverse.org`) are accessible via HTTPS.
- No need to log in or configure API Key.

## Usage

After enabling the plug-in, you can use natural language to make image matching requirements, such as "find a photo of a wind farm for the cover." The Agent will call the `image_search` tool and return the original image URL, thumbnail, size and authorization information.
