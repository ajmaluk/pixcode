# Todo 50: Provider Enabled and Account Access Entitlement

> State: Finished
>
> The date of the event is 2026-08-31
>
> Pre-set relationship: ToDo 49 pre-delete the fictitious Account API Provider and restore the authenticity of the Family's custom API.

## 1. The problem is

Current Provider Top `enabled` is simultaneously expressing two different things:

```text
It's normal. Built-in
└─ Personal enabled=true Indicates that the user has added it to the current configuration

Account Provider
└─ Account enabled=true/false Indicates whether the current account is eligible for a plan
```

Resolver also interpreted the two as a unified enforcement of the lockdown. This makes it impossible to independently express whether the user of the plugin has enabled configuration plugin and whether the plugin account has access to this plugin.

## 2. The final contract is

The top layer of the Provider retains the `enabled`, but only indicates whether the Provider configuration is enabled and added to the user's current configuration layer. The account qualification is narrowed to corresponding Access:

```ts
type ZhipuAccountAccessConfig = {
  type: "account";
  family: "pixcode" | "account-provider";
  mode: "start-plan" | "individual-coding-plan" | "team-coding-plan" | "off-peak";
  entitled: boolean;
};
```

- `entitled` is only present in `account`;
- Built-in exclusive to `type/family/mode`; Account Overlay only allows coverage of `access.entitled`;
- Personal Overlay prohibits modifying any Access field on a fixed Account Provider;
- The abundant copyright evidence of Account Service is projected to `entitled` only after entering Effective Provider Config; unknown according to existing LKG/fail-closed processing;
- Provider does not add `available`, `configured`, `activated` or a second set of state DTOs.

## 3. Settings and Registry

```text
Built-in Provider Config
Account Provider Config
Personal Provider Config
            |
            v
Effective Provider Config
├─ enabled
├─ visibility
├─ access
│  `─ entitledJust account)
└─ models
            |
      +-----+-------------------+
      |                         |
      v                         v
 Settings View             Provider Registry
 ├─ visibility             ├─ enabled
 ├─ enabled ├─ access entitled (Account)
 │  ├─ trueMain list         ├─ Provider Full
 │  `─ falseAdded menu       ├─ Model enabled
 `─ Configuration issues                `─ Model Full
```

```ts
const accessEntitled = provider.access.type === "account" ? provider.access.entitled : true;
const providerExecutable = provider.enabled && accessEntitled && providerComplete;
const modelExecutable = providerExecutable && model.enabled && modelComplete;
```

- Normal Built-in: Built-in `enabled=false`; adding the provider to write Personal `enabled=true`; deleting the overlay is false;
- Personal-only: when creating `enabled=true`, the entire definition disappears when deleting;
- Family API: Built-in `enabled=true`, fixed display, no power-off button; Key failure only causes incompleteness;
- Account Provider: Built-in `enabled=true`, fixed display; Account Overlay only updates the `access.entitled` and account model facts;
- Off-Peak: Built-in `enabled=true`, `visibility=hidden`,Account Overlay update `access.entitled`.

## 4. Scope of implementation

1. Provider Access Config, JSON Schema, Overlay and sequencing add `account.entitled`;
2. The Account Source Schema only allows the account provider to write `access.entitled` and reject `type/family/mode`;
3. Account Resolver changed the Provider top layer from `enabled` to `access.entitled`;
4. Account Built-in/Off-Peak Provider is fixed at the top level of `enabled=true`; the normal Built-in's false/Personal true behavior remains unchanged;
5. Registry Resolver check Provider `enabled` and Account `access.entitled` respectively;
6. Settings View directly by `enabled` will put the normal Built-in into the main list or add menu, entitlement does not change Settings placement;
7. delete Provider `enabled` as a judgment, naming and commentary on the plan rights;
8. Model Config `enabled` is unchanged.

## 5. Test and completion standards

- The normal Built-in add/delete changes only Personal `enabled`;
- The account provider `enabled=true, entitled=false` is fixed but not entered into the Registry.
- Account Provider `enabled=true, entitled=true` and access to the Registry when complete;
- The API Key Provider Schema does not accept or require `entitled`;
- Account Overlay cannot rewrite Access identity, only `entitled` can be changed; Personal cannot rewrite Account Access;
- The LKG/fail-closed behaviour of entitlement unknown remains current;
- Settings, Registry, ModelFactory, Off-Peak, Start, Individual, Team are all guided by the test;
- `rg` proves that Account Resolver no longer writes `enabled` on the Provider top layer;
- `pnpm typecheck`, `pnpm lint`, related E 2 E and `git diff --check` are passed.

## 6. Implement results and verify

- `account.access.entitled` has entered Config, Strict Schema, Protocol and Effective Provider; Account Overlay can only write `builtinModelIds` and `access.entitled`, and can no longer cover the Provider top layer `enabled` or Access identity.
- Account/Off-Peak Built-in Provider Fixed `enabled=true`; Resolver separate checkconfiguration participating state, account entitlement, Provider integrity and Model integrity, no longer carrying two semantics with the same bullet value.
- Settings placement only reads Provider `enabled`; entitlement only affects the executability of the Registry. The settings page no longer provides the general Provider activation button, showing only read-state; the addition/removal of normal Built-in is still done by the formal Personal Overlay process.
- Account Resolver,Source fail-close,Registry,Settings View,Off-Peak and Start/Individual/Team routing tests are passed; `pnpm typecheck` is passed, `pnpm lint` is 0 error (the rest of the existing warning is not in this Todo).
- This round of changes to file-oriented format checks is passed with `git diff --check`; the full-service `fmt:check` is still blocked by existing illegal HTML and binary `gb2312.js` in Electron documents, and the baseline is not covered by the modification of unrelated files.
- The total `pnpm test:unit` result was 12,749 passed, 25 skipped, 2 failed; the two failures were the existing CUA non-macOS stable identity expected drift, and the V 4 modeltrigger Provider name showed expected drift, both of which were independently replicated and not within the path of the Provider Access/connectiontest modification. The 410 article Provider related routing test and the 60 article CLI routing test were all passed.
