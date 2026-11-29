# Conversation workspace target analysis

The module combines the operation ports provided by Root to resolve directories and identities for "working outside the project". The window tab store is the only owner of the tab, and the Registry/SourceManager is the only owner of the remote connection and Source ownership; the parser only reads the facts and does not save a copy.

The remote end cannot unbind the project and directly rejects the target without project. The same path does not mean the same device; Source resolution only consumes persistent alias, and ambiguous results are not guessed. workbenchTarget only resolves split screen focus, the final creation is still left to the ProjectService based on explicit project access. Locally continue to use the existing directory resolution port. The caller only uses public entries and contracts.

Reason for repair: The original parsed file falls in the unmanaged ui module, blocking pre-push. Now an independent app layer is used to host port orchestration, and the contract adopts a minimal read-only tab view to avoid reverse dependence on Root / Zustand.

This module does not change desktop continuous, mobile replayable/shared-host, connection reuse, or persistence boundaries; the specific open behavior and retry semantics continue to be the responsibility of the injection port.

The plug-in creation menu and controller reuse the workbenchTarget to parse the focus item; the settings menu only initiates the same creation command, and the pre-fill is consumed after the target session is successfully created, and does not hold the second project status.
