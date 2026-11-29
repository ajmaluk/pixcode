# Environmental blueprint by Provider

> This article is about understanding the way the Provider owns, deploys and long-term mindsets of the boundaries, not current implementation explanations, nor the extent of the work that the Provider rebuilds that needs to be completed once.

Provider design needs to be applied to the cloud environment of the future, both on-premises, and in SSH. The functions are described here by logical characters; the characters can be run within the process or carried by a host, worker or remote service.

## The Logical Role

```text
Entry
├─ Desktop App
├─ Prompt CLI
├─ TUI
└─ Web / Remote Client
        |
        v
Environment
├─ Provider Config Facts and Accounts
├─ Provider Registry
├─ Session with Agent Implementation
├─ Workspace file, command and Git capability
└─ Environment Sustainable data
        |
        v
Model Provider
```

Entry is a user-generated expression. Environment has real configuration and execution facts. When cross-process or cross-network, the Environment API is responsible for transmitting some of the external capability; the Agent, Registry and file within the Environment are interfaced or dependent on collaboration in the process.

Environment API is the deployment boundary, and does not require all Services to become independent servers.

## Ownership of Provider

The Environment of the executing Agent has Provider Config, account facts and Registry:

```text
Local Environment
└─ Local Provider facts / Registry

SSH Environment
└─ Remote Provider facts / Registry

Cloud Environment
└─ Cloud Provider facts / Registry
```

Desktop, Prompt CLI, TUI or Web are just different entries. They view, select and execute models through the target environment. SSH Environment ultimately uses remote own Provider facts; local App should not be a permanent source of remote Provider configuration facts.

## The boundaries of the Provider domain

The Provider domain receives the following inputs:

```text
PixCode Built-in Provider Config
Account Built-in Provider Config
Personal Provider Config
PixCode Built-in Model Config Rules
Personal Model Config Rules
ModelSelection
Authentication when requested Service
Provider Adapter dependencies
```

It provides:

```text
Provider Registry View
Model selection / settings facades
Model creation
Model request execution
Usage / Trace identity
```

Provider domain does not detect configuration from JSON, database, host memory, RPC or remote management services. Renderer, React, Electron, Session Runtime and persistence implementation are not dependent on the core module of the Provider.

## Recycling in the process

`pixcode-cli` is a physical package and executable file, containing three Entry/Run roles and a common Core:

```text
pixcode-cli package / executable
│
├─ Shared Core
│ └─ Agent, Submission, Registry, Model, Adapter
│
├─ Core Worker
│  └─ I will Shared Core Packaged stdio Protocol process
│
├─ Prompt CLI
│  └─ Calls in the current process Shared Core
│
└─ TUI
   └─ Calls in the current process Shared Core
```

Prompt CLI, TUI and Core Worker are implemented using the same Provider domain. Prompt CLI and TUI can be installed in the current process with localfile, command, network and Session Store; they do not need to be used to call Core and restart the Server.

Windowmanagement, remote Workspace, operating sync and native platform integration are taken over by Host or dedicated Environment services, without the need for CLI/TUI internal replication.

## Current mapping of desktop

The following is a description of how the current desktop process carries out the following logical functions:

```text
Renderer
    |
    | MessagePort / Service RPC
    v
Local Host
├─ Provider Settings and external capability
├─ Workspace / Worker lifecycle
├─ The time to work
└─ Remote connection
    |
    | stdio Agent Protocol
    v
Core Worker
├─ Shared Core
├─ Agent Loop
├─ Model / Adapter
└─ Session execution
```

The current app is Workspace management Core Worker, to isolate Worker crashes from the impact of other Workspace and Host. This is a deployment and stability policy, which does not define the Provider domain, which must be implemented by copying Workspace.

Host and Worker use the same Provider domain to implement, each building a Registry based on the facts of the Environment. The full Registry Snapshot has been removed from the official fact chain; M 4 has also deleted the `turnRuntimeModel`/Runtime Overlay used by the time-task. Host only provides standard Selection and dynamic Request Auth for single submissions, and no longer sends static snapshots of Provider/Model.

## SSH and Cloud deployment

```text
Desktop / Web Entry
        |
        | SSH / HTTP
        v
Remote Host Server
        |
        | local protocol / stdio / in-process
        v
Remote Core Worker
        |
        v
Shared Core
```

Remote Host Server exposes cross-network capability, responsible for connection, authentication and worker lifecycle. Remote Core Worker still uses the same Registry, ModelFactory, Model and Adapter interfaces as the original.

High frequency capabilities such as file and command can be deployed with different service clusters in the same machine room; whether the cross-process is determined by deployment. Core relies on capability interfaces, not RPC-shaped write agents.

## PixCode Built-in configuration release with Environment sync

The service end uses the `/api/v1/client/configs.data.configs.pixcodeBuiltin` atomic release PixCode Built-in Provider Config and PixCode Built-in Model Config Rules:

```text
Bundled / Remote PixCode Built-in Release
├─ Provider Config
└─ Model Config Rules
        |
        | Environment owner fetch / cache
        v
Environment `<platform>/<appVersion>/<endpointKey>/active.json`At the same time, Endpoint of LKG)
├─ Host Registry
└─ Core Worker Registry
```

Each environment only caches its own Active; the desktop does not push local Built-in to the Remote Environment. Host is responsible for remoterefresh, Worker only consumes activity files. The Prompt CLI/TUI is the same as the entry when the host is not present. The service is temporarily unavailable when continue using Bundled or LKG; version is sorted by Release revision, and the client does not guess new or old by file time.

The endpoint here is the PixCode control panel Origin for the Environment current configuration, not the model API endpoint. Different Endpoints use different Active/LKG and refresh control directories, without cross-Endpoint revision comparisons or back-to-back.

This implementation does not unify other Client Config requests, nor does it change Personal/Account Overlay, credential or end-of-service authorization. Built-in release business integrity access, gradual rollout and auditing are still follow-up work to the release process.

## Provider authority in remote environment

While the desktop connection is remote workspace, the remote environment still has its own Provider Config, Credential Store, Registry and ModelFactory. `desktop-attached` only expresses that Desktop can remotely operate the Environment, not that the Provider Runtime of Desktop Environment extends to remote:

```text
Desktop Entry
├─ The exhibition Remote Settings / Selection View
├─ submit ModelSelection
└─ Control Remote Session
        |
        v
Remote Environment
├─ Remote Provider Config
├─ Remote Credential Store
├─ Remote Provider Registry
└─ Remote ModelFactory
```

Desktop does not insert a full Registry Snapshot, Runtime Model, Account Built-in Config or requestcredential into Remote Worker. Remote Worker always creates Model from the Registry of the Remote Environment.

The configuration and credential how to reach remote is an independent Provisioning product capability, which does not change the operating authority, nor is it within the scope of the current Provider Refactor or M 4 implementation. The following records must maintain the ownership boundaries:

```text
Step 1: Remote as the only real-world executable
└─ delete Desktop -> Remote of Provider Runtime Injected

Step 2: Continued Writeremote with independent sync Store
Local Config / Credential
        |
        | Remote Environment Automated provisioning sync
        v
Remote Config / Credential Store
        |
        v
Remote Registry Rebuilding Yourself

Step threeApp Remote settings and logins
└─ Calling Remote Settings / OAuth Service
```

The second step is to use the Remote Environment as the only sync unit: a single-flight lane of multiple Workspace/window shared Desktop Main, Main coordinating only identity, interfaces and online hosts; the selected Window Host now reads Local Source and calls Remote Target. The sync product must first fall within the Remote Environment's own configuration and credential boundaries, and then be changed by the Remote Source release. Sync links do not directly build Registry, Model or Request Header, nor are they an online reliance on each model request. Even if sync is temporarily stopped, the remote will still run using the last successfulwrite's local factcontinue.

Follow-up is either directed to editremoteconfiguration in the App or remote login, as is remote operation of Remote Environment Service. The credential exchange and persistence occur in the Remote Environment; Desktop does not use its own Credential Store as a source of remote query authentication.

## Environment configurationsync

The sync configuration between the environment can be explicit. Target Environment syncresultwrite its own configuration boundaries and recreates Effective Provider using its own PixCode Built-in Config and Account Built-in Provider Config:

```text
Environment A Personal Config
          |
          | explicit sync
          v
Environment B Provider Config Service
├─ Environment B PixCode Built-in Config
├─ Environment B Account Built-in Provider Config
└─ synced Personal Config
          |
          v
Environment B Registry
```

The syncprotocol also needs to define the target environment, conflict, credential and managementfield policies. Sync can run continuously, but only in charge of the Store of the updatetarget Environment; Registry refresh and model execution still occur entirely within the target Environment.

## Two types of account built-in provider state

```text
The facts of static selection
├─ PixCode Built-in Provider Config
├─ PixCode Built-in Model Config Rules
└─ Account Built-in Provider Config
   └─ enabled + Start Account Model Member

The dynamic request state
├─ login Token
├─ One-time security validation / The dynamics Header
├─ Cache and refresh
└─ Mandatory updates after authentication failure
```

Registry uses static selection to determine which Providers and Models are current. Dynamic requeststate is provided by dedicated Service management when the Model/Adapter actually initiates a request. For details on the boundaries, see [`../registry/model-creation.md`](../registry/model-creation.md).

Start Plan, Individual Coding Plan and Team Plan each have a stable provider ID and share account provider type and execution infrastructure; the Provider Family is used for product grouping only and does not replace the provider ID. Normal structured connection selection enables only one of the matching Providers, so Model Selection only shows current connection; settings can simultaneously display these fixed Providers and their activation states, without allowing the same Provider to deform when running between Individual and Team.
