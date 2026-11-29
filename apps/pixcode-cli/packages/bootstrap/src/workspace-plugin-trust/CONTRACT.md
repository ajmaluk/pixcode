# workspace-plugin-trust

Project `plugins.dirs` User domain trust record for directory plugins (spec: `docs/plugins/workspace-plugin-dir-trust.md`).

Invariants:

- The record is only stored in the storage root of the target Host user `security/workspace-plugin-trust-v1.json`; the project file cannot overwrite the storage root.
  Files with the same name in the warehouse will not be read.
- The record key is Trust identity (the same resolver as Hook trust) + plug-in root relative path + statement summary; access is only allowed if the three are accurately matched.
- TrustWrite rechecks the current claim within the file lock; rejects writes instead of overwriting if the storage is corrupted.
- This module does not execute the plug-in code, nor does it change the project configuration; the access determination is completed in the plug-in discovery according to the records given by this module.
