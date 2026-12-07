# 14 — Officially issued: CDN Deployment and Internal Catalog

Status: in-progress

## Parent

[Preloading tool](../../preinstalled-tools/README.md)

## What to build

Resource issuer deploys validated resources CDN, the built-in catalog fills the relative path. 2026-11-06 User confirmed access to 15 resources uploaded, default only `https://pixcode.uthakkan.in/releases/preinstalled-tools`; The environmental variable covers still an orderly candidate. Upon completion, the user can download the preloading tool for the corresponding platform.

> 2026-12-05 correction: the site domain now serves only the marketing site and returns 404 for `/releases/preinstalled-tools/*`. The app default is `https://cdn-zcode.z.ai/zcode/preinstalled-tools`, which hosts the published archives.

We'll take over the old ones. [Document Tool Preset 11](../document-tool-preinstall/11-real-resources-and-local-full-chain.md) Real CDN Part of it. The first step is completed by the publisher (manual); Once deployment is complete, Agent Writes and authenticates the datalog.

- To the publisher:
  - Archive and description of resources per resource;
  - `LICENSES/` and `SOURCES.json`;
  - GPL The component ' s source package, which is used for archiving.
- The publisher uploads the archive to each base site `archive.path`, create the tape with the release command `archive.path` , write in the internal catalog. The base and path rules are shown in the "download address" specified.
- Writing conditions:
  - macOS The entry for the arm64 can be written after 12 is passed.
  - The entries for other platforms will not be written until the corresponding platform has been adopted in 13.
  - Law (Journal)[01](01-license-review.md)) Unadopted resources, not included.

## Acceptance criteria

- [ ] Formal build can be real. CDN Download and Install macOS Arm64's five resources.
- [ ] Default requests only `pixcode.uthakkan.in`; If multiple base addresses are configured, try the next candidate in the configuration order after failure (PT-10).
- [x] Size of each entry in the catalog SHA-256, consistent with the resources delivered.
- [ ] GPL The component 's source package is already in place CDN It's in the archives. `SOURCES.json` . The address can be accessed.
- [ ] The material requested in the concluding observations has been implemented.

## Blocked by

- [01 - Legal confirmation: obligation to distribute pre-assessed resources](01-license-review.md)
- [12 — This is it. macOS Arm64. Real resource chain.](12-macos-arm64-full-chain.md)
- Additional requirements for entries for each platform [13](13-other-platform-verification.md) The corresponding platform is approved.

## This is the connection.

- Resource scope and version are available [List of built-in resources](../../preinstalled-tools/README.md#list-of-built-in-resources-2026-11-06). Only uploaded bytes are used this time, and no repackaging is carried out and no resource identity is changed.
- Upload check complete: 30 files, 1835783848 bytes, size of all objects, CRC64 and CDN (b) Access; Archive SHA-256 Consistent with resource description.
- The original receipt and inspection of legal and other platforms is still recorded on the related ticket, no reason why CDN Upload or this code access automark complete.

- 2026-11-06 Technology access certification: macOS 26.5.2 Arm64 Development Build-up used built-in list, no CDN Coverage, installation of authentic downloads of five tools and pass of seven public entrance checks; Re-approve with empty list 2/2 PASSRecords `desktop-e2e-20261106070932810-p22478-6662e2670f4e28ce`.(a) No re-trying branch was triggered in this round; It is not a substitute for formal distribution construction, original acceptance of other platforms or legal findings.
