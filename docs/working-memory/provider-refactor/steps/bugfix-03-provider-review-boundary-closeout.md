# Bugfix 03: Provider Review The border closure

> State: Finished
>
> The date of the event is 2026-08-27
>
> Source: Provider Refactor Recently launched a series of bugfix-by-bugfix reviews of restore and settings interaction
>
> The following is the list of the official languages of the Republic of Kazakhstan: [`Todo 23`](./todo-23-provider-refactor-decision-gap-closure.md)

## 0. Task positioning

The recent Bugfix review has resolved four border issues that do not require a redesign of the Provider main architecture:

1. The first time the account resolved the failure, the fail-closed overlay missed the Off-Peak Provider;
2. The maximum output Token is simultaneously present in simplified input and two editentry points in complete JSON, which may silently cover user input;
3. Default restore is configured to deletefile outside the file lock, and there is a cross-process delete mode;
4. Host uses the General Provider Parser and manual access when executing the process sync Account Overlay to PixCode CLI, without using the Account Source exclusive Schema.

This task does not change the three-layer Overlay, Host/CLI process functions or Account Config sync architecture:

```text
PixCode Built-in Provider Config
        |
        v
Host Account Resolver
        |
        v
Account Provider Overlay Snapshot @ revision
        |
        | provider/updateAccountConfig
        v
CLI Account SourceLocal copy of facts
        |
        v
Personal Provider Config
        |
        v
CLI Effective Provider Registry
```

Host continues to have current account connection and plan fact authority in Desktop-hosted mode; CLI save revisioned Account Overlay copies to build its own Effective Registry and Active Model. The protocol does not issue account credential, does not sync the complete Registry, nor does it allow CLI to update queries and analyze a set of account upstream facts.

## 1. Account fail-closed Cover Off-Peak

### 1.1 Current problems

`createFailClosedAccountProviderConfigSnapshot()` current is only available for the `access.type = "account"` Built-in Provider release `enabled=false`. Two Off-Peak Providers use:

```ts
access: {
  type: "account";
  family: "pixcode" | "account-provider";
  mode: "off-peak";
}
```

They do not have an explicit `enabled=false` in the Built-in, and Resolver explains the `enabled` deficiency as enabled. Thus, the regular account provider is closed when the first account fails, while the off-peak provider may still access the Registry and be projected by the off-peak exclusive Model Selection View to the fixed provider ID.

```text
For the first time Account Resolving Failure
        |
        v
Just close account
        |
        v
Off-Peak enabled The lack of true
        |
        v
The entrance Registry / Off-Peak Selection View
```

### 1.2 Target behavior

When the first account is unknown and there is no Last Known Good Snapshot, all Built-in Providers controlled by the Account Overlay must be explicitly closed:

```text
Account-controlled Provider =
  access.type === "account"
```

Todo 26 has unified the static identity of the ordinary account with the Off-Peak as `account`, and is distinguished by the product path of the `mode`. Regular Account Resolver uses the same account-controlled determination as fail-closed and can no longer maintain the old Access Type white list.

### The 1.3 is accepted

- When the first account fails, the Start, Individual, Team and the two Off-Peak Providers are `enabled=false`;
- The normal API Key and Personal Provider are still available;
- Off-Peak Model Selection View does not include fail-closed Provider;
- After the account refreshsuccess, replace the fail-closed Snapshot with a new revision atom.
- The Off-Peak Provider ID, Provider group, visibility or request period authentication runtime agreement is not modified.

## 2. Maximum output Token for a single editentry point

### 2.1 Delete repeated UI

Settings page delete the maximum output Token Option Spec JSON editor and the corresponding Draft field. The official configurationcontinue at the bottom is:

```ts
optionSpecs: {
  maxOutputTokens: {
    type: "limit";
    max: number;
    default: number;
  };
}
```

`LimitOptionSpec`, Provider Schema, Effective Model Config, Model Options validation or Runtime use of `max/default` cannot be deleted. The level of reasoning option spec json and reasoning mapping json continue to be retained.

### 2.2 Is the only inputsemantics

The default output of the user's token is the default output of the user's token. The comparison benchmark is the inheritance of the `max`, which is determined after excluding the current Personal `maxOutputTokens` slot, denoted as `inheritedLimit`: `N`

```text
N <= inheritedLimit
└─ max     = inheritedLimit
   default = N

N > inheritedLimit
└─ max     = N
   default = N
```

Example:

```text
Inherited: max=32000, default=16000

input 8000
-> Personal: max=32000, default=8000

input 64000
-> Personal: max=64000, default=64000

Then re-input 8000
-> Personal: max=32000, default=8000
```

The third step is to restore `max` to `inheritedLimit`, and not to use the Effective `max` that has already been expanded by Personal as a benchmark. The input is equal to `inheritedLimit` and the `max` is set to this value. `default`

User input expresses explicit Personal intent; even if `N` happens to be the successor to `default`, it still saves as explicit Personal slot. The empty input box deletes the `maxOutputTokens` Personal slot and re-inherits it; the restoredefault box removes the entire Personal Model Config Overlay of the model.

The complete Model Config must be able to parse `inheritedLimit`; the default display specifies validationerror, and cannot be guessed based on modelId,Provider type or any constant.

### The 2.3 is accepted

- page only has one output Token editentry point;
- Input less than, equal to, or greater than the inherited limit generates the complete `LimitOptionSpec` according to the above rule;
- When the limit is expanded, the input is smaller, and the limit is inherited by `max` restore.
- save, reopen and JSON round-trip value not drift;
- The restoredefault deletes the entire Personal slot.
- There is no longer a priority for JSON to silently overpress digital inputs.

## 3. Configured Default Restore within the lock

### The following is a list of the countries of the world: 3.1

Configured Default is an Environment-level, reconstructed Model Selection preference, not Provider Config:

```ts
{
  providerId: string;
  modelId: string;
  options?: ModelSelectionOptions;
}
```

File corruption cannot block Registry, Model Selection View or PixCode CLI execution from starting; ignoring or deleting determines the preferences of the corrupted, and using Registry fallback is the correct policy.

### 3.2 Current competitive position

Current to achieve all the failures of capturing `withFileLock()` and delete the target file after leaving the file lock:

```text
The process A                         The process B
-------                        -------
Read or lock operation failure
Get out of here withFileLock

                               Get locked
                               Write legally Configured Default
                               Release the lock

rm(filePath)
└─ delete B Just write a legitimate preference
```

At the same time, the lock access failure, permissionerror, temporary IO error and JSON/Schema damage are merged into the same restore action. The following types of errors cannot prove that the file content is corrupted and should not be triggerdeleted.

### 3.3 Target behavior

```text
withFileLock
    |
    ├─ successread
    |    |
    |    ├─ JSON/Schema Legal -> Back to the drawing board Selection
    |    `─ Confirm content is corrupted     -> Delete in the same lock and return undefined
    |
    `─ Can't get the lock / Temporary IO failure
         `-> This round of ignoring preferences and reportrestoreevent
```

Configured Default is reconfigurable, so it does not require restorebackup as in Personal Config; however, delete must satisfy the default content to determine if the default content is corrupted and if the default file is still in place. Legacy importer failure cannot delete the official file of another process later to write.

### The 3.4 is accepted

- Illegal JSON, illegal Schema or unsupported version will not block boot;
- confirm is deleted only under lockstate when damaged;
- The lock access failure, readpermissionerror and temporary IO error only cause this round of fallback, not deletetargetfile;
- concurrencysave and damaged restore cannot delete laterwrite legitimate Selection;
- save and readcontinue retain the complete structured `ModelSelection.options`.

## 4. Account sync using the exclusive Source Schema

### 4.1 Boundaries of responsibilities

Host Account Resolver is now responsible for analyzing the upstream results of the login, plan and team interface into an Account Provider Overlay. CLI syncentry point does not re-analyze account operations, only physical Schema validation and Snapshot replacement:

```text
Host Account Resolver
└─ Upstream account facts -> Account ProviderConfigMap
        |
        v
Protocol JSON Envelope
        |
        v
CLI parseAccountProviderConfigMap()
        |
        v
Mutable Account Source.replace(snapshot)
        |
        v
General Registry Resolver Implementation Overlay
```

The syncentry point must not:

- The `access.type` access restriction is written by hand using the general `parseProviderConfigMap()`;
- The first is the account connection resolution.
- Auto-spell an Account Config based on Provider ID, Family or Access Type;
- The user can use the queryaccount, plan or credential;
- `label`, `api`, `group`, `visibility`, `modelIds`, etc. are not part of the Account Source field.

### 4.2 Target accomplishment

`parseProcessAccountProviderConfigSnapshot()` is the official `parseAccountProviderConfigMap()` direct call to `providers`. The general Provider Parser and manual access restrictions for deletesyncentry pointexisting.

Account Source exclusive Schema continue Mechanical limit current allowed field:

- `enabled`;
- The `builtinModelIds` is subject to currentaccount restrictions;
- Facts about non-sensitive products and protocols of Account Access

Off-Peak Account Overlay only syncs `enabled`, so switching to the exclusive Schema does not affect Off-Peak. Public `accessId` has been deleted by Todo 23 / 26; the Account Source Schema does not accept public credentialreference for any alternative name.

### The 4.3 is accepted

- Legal Start, Individual, Team Account Overlay can be used to cross the process round-trip;
- `{ enabled: true/false }` Off-Peak Overlay can be used for round-trip across the process;
- Account syncreject API Key,Endpoint,Headers,label,group,visibility,Personal modelIds;
- CLI does not re-enact Resolver for account operations;
- The syncmessage does not contain JWT, API Key, Team Key, Temporary Header or Credential Store key;
- Host uses the same Account Snapshot revision as CLI, with CLI only savelocal execution copies.

## 5. The border with Todo 23

This bugfix can be completed independently without waiting for Todo 23:

- The following is a list of the most commonly used methods of data processing.
- The maximum output Token is the only entry point with the certainty `max/default` derived;
- Configured Default lock within restore;
- Account is a cross-process exclusive Schema.

The following issues are not compensated in this Bugfix, which was completed by Todo 23:

- delete public `accessId`, account credential and connection version to recover Account Service;
- Model edit the host mutation of an atom;
- rename, membership, model order and personal rule and submit transactions;
- Savefailure keeps the dialogue with the Draft;
- Personal,Inherited and Effective Preview are separated by a quadruple Draft;
- Built-in simplified editing with Personal-only complete editing;
- The final facts of the design, feature graph and old Todo are zero.

## 6. Implementation order and completion conditions

The implementation must be done in test order and recommended:

1. Write a failuretest for fail-closed Off-Peak, Configured Default concurrencyrestore and Account Source Schema;
2. Restoring the three-field/persistence boundaries;
3. For the largest output Token, write a failuretest after enlargement and restoredefault, smaller than, equal to, greater than,
4. delete the JSON UI and achieve the only input derivation;
5. Run the Provider, Provider Node, Bootstrap, Services and UI oriented test;
6. The following steps are used to perform the `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check` and `git diff --check`;
7. Check Desktop/Web/Mobile, Chinese with settings page under both topics without layout or interactive regression;
8. Submit Conventional Commit and update this file state with implementing evidence.

Only four acceptance requirements are met, and no new second set of Account Resolver, Provider Parser, Model Config DTO or runtime model specifications are required to mark this bugfix as complete.

## 7. Implementing the result

- The Off-Peak fail-closed Schema for 1 and the Account Source exclusive Schema for 4 have been completed by prior submission;
- Confirm JSON/Schema/version deletion in the same file lock when damaged; lock read and Legacy importer failure only fallback this round, no longer external lock deletion; illegal content and non-content readfailure have regressiontest; 3
- The second 2 item is completed with Todo 27: delete the complete `maxOutputTokens` JSON editor and corresponding Draft field, the only digital input expresses the Personal defaultoutput value `N`, the determination is `max=max(inherited.max,N)`, `default=N`; the blank re-inheritance; the smaller than, equal to, greater than, and later enlarged resisons are regressiontest;
- UI orientation test with root `pnpm typecheck` has been passed; the final lint, format and full-volume regression evidence is added with Todo 27 closure record unified.
