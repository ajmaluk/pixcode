# Image Search for PixCode

[Chinese document](./README_CN.md)

This plugin registers the local PixCode `image_search` MCP server so the agent can look up openly licensed illustrations and reference photography while producing documents, slides, posters, or web pages.

## Components

- MCP server `image_search` (stdio), namespaced as `plugin:image-search:image_search`.

## Requirements

- Outbound HTTPS access to Wikimedia Commons (`commons.wikimedia.org`) and Openverse (`api.openverse.org`).
- No account sign-in or API key is required.

## Usage

Once enabled, ask for images in natural language — for example `"find a photo of a wind farm for the cover"` — and the agent calls the `image_search` tool. Results include direct image URLs, thumbnails, dimensions, license metadata, and attribution.
