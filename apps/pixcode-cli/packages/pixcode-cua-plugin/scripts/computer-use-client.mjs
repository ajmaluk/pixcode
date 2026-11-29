/**
 * Computer Use SDK - `cua` object surface visible to the model (only computer part, excluding browser).
 *
 * Design document: pixcode-cua/docs/refactor-port-specs/2026-09-10-cua-sdk-v3-api.md
 *
 * Three Principles (Document §1):
 *   R1 namesake and signature - public method names, positional argument order, option key names, and return types remain frozen.
 *   For abilities outside the public R2 interface, first ask if they can be deleted; the remaining ones can only appear in the optional option keys and optional parameters at the end.
 *      Or `cua.computer` escape mouth. The number of additional members on `Target` must be 0.
 *   R3 security semantics are only hidden but not deleted - state_id strong verification, frame precise raster, possible_sent anti-replay,
 *      Controller lease and kill switch are all retained and changed to internal fields or typed errors.
 *
 * Two deliberate semantic choices (documentation §5):
 *   1. The Worker of node_repl is brand new every time `js` is called, and `const app` cannot live to the next cell.
 *      stateId/frameId/diff baselines are held by the shared host's runtime session, so the next
 *      `getApp` in cell is rebinding rather than reobservation.
 *   2. If the action fails, ComputerUseError will be thrown with actionSent - the action cannot be made into a simple Promise<void>.
 *      That will lose the "may have been issued" information; this semantics is event-driven and must be retained.
 *
 * Not integrated Browser Use: browsers / getBrowser / createBrowserTab / getTab does not exist here;
 * `State` does not have a `browsers` key; `Target` is only implemented by App and does not share a type with the browser's Tab.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";

const BRIDGE_SYMBOL = Symbol.for("pixcode.node-repl.computer-use-bridge");

/** A living tool surface (= `cua.computer`). The source of truth for the protocol layer is in pixcode-cua/src/tools/manifest.ts. */
const COMPUTER_METHOD_NAMES = Object.freeze([
  "list_apps",
  "list_windows",
  "get_app_state",
  "left_click",
  "scroll",
  "left_click_drag",
  "type",
  "set_value",
  "select_text",
  "key",
  "perform_action",
  "paste",
  "request_access",
  "stop_computer_control",
]);

/**
 * Platform shrinkage: Some tools don't exist on some platforms. The source of fact is pixcode-cua/src/tools/manifest.ts
 * TOOL_PLATFORM_EXCLUSIONS - The handler is not registered there, and it is not linked to `cua.computer` here.
 * Both sides must be consistent, otherwise the model will see a method that reports an error when called, and will guess the alternative writing method.
 *
 * 2026-09-16: `open_application` has been **deleted** entirely on the producer side (no longer just excluded by darwin)——
 * Startup and activation are merged into the transparent pull-up of get_app_state (see the description of pixcode-cua/src/tools/manifest.ts),
 * There is no longer a separate startup/activation primitive for the model face. So this table is temporarily empty:
 * It is kept because the "shrink by platform" mechanism itself is still needed, and the next platform-specific tool will be added directly.
 */
const PLATFORM_EXCLUDED_METHODS = Object.freeze({});

/** Methods that will change the UI. Success is void, failure throws an error; this set determines the possible_sent determination path. */
const MUTATING_METHODS = new Set([
  "left_click",
  "scroll",
  "left_click_drag",
  "type",
  "set_value",
  "select_text",
  "key",
  "perform_action",
  "paste",
  "stop_computer_control",
]);

// ──────────────────────────────────────────────────────────────Error

/** broker error code → SDK error code. Unknown codes belong to INTERNAL and will never succeed silently. */
const ERROR_CODE_BY_BROKER = Object.freeze({
  permission_denied: "PERMISSION_DENIED",
  not_authorized: "NOT_AUTHORIZED",
  launch_failed: "LAUNCH_FAILED",
  invalid_request: "INVALID_APP",
  element_unavailable: "ELEMENT_UNAVAILABLE",
  not_settable: "NOT_SETTABLE",
  not_selectable: "NOT_SELECTABLE",
  action_unavailable: "ACTION_UNAVAILABLE",
  foreground_required: "FOREGROUND_REQUIRED",
  controller_busy: "CONTROLLER_BUSY",
  broker_unavailable: "HELPER_UNAVAILABLE",
  version_mismatch: "VERSION_MISMATCH",
  stale_socket: "HELPER_UNAVAILABLE",
  timeout: "TIMEOUT",
  unimplemented: "ACTION_UNAVAILABLE",
  method_not_found: "INTERNAL",
  internal: "INTERNAL",
});

/** Only these codes must be re-observed before retrying the same action. */
const REOBSERVE_CODES = new Set([
  "ELEMENT_UNAVAILABLE",
  "STALE_STATE",
  "STRUCTURED_STATE_UNAVAILABLE",
]);
const NEVER_RETRY_CODES = new Set([
  "CONTROLLER_BUSY",
  "CONTROL_STOPPED",
  "PERMISSION_DENIED",
  "NOT_AUTHORIZED",
  "VERSION_MISMATCH",
  "ACTION_UNAVAILABLE",
  "NOT_SETTABLE",
  "NOT_SELECTABLE",
]);

class ComputerUseError extends Error {
  constructor(message, { code, actionSent, dispatchStatus, details } = {}) {
    super(message);
    this.name = "ComputerUseError";
    this.code = code ?? "INTERNAL";
    // The default of false is intentionally conservative: only set to true if the receipt explicitly says it was issued.
    // The reverse (default true) will cause the model to give up retrying an action that has never been issued.
    this.actionSent = actionSent === true;
    if (dispatchStatus) this.dispatchStatus = dispatchStatus;
    this.details = Object.freeze({ ...(details ?? {}) });
    this.retry = this.actionSent
      ? "reobserve"
      : NEVER_RETRY_CODES.has(this.code)
        ? "never"
        : REOBSERVE_CODES.has(this.code)
          ? "reobserve"
          : "retry";
  }
}

function parseJsonRecord(text) {
  if (typeof text !== "string") return undefined;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Same as above, but doesn't exclude arrays.
 *
 * Bug reason (2026-09-11 real device): The envelope of list_apps is a **bare JSON array**, and
 * inventory() uses parseJsonRecord to parse it - that function explicitly returns undefined for arrays,
 * So the following `else if (Array.isArray(parsed))` is a dead branch that can never be entered.
 * listApps() always returns []. Based on this, the model determines that "the application list is empty and may need to be initialized/request permissions first."
 * Three cells were bypassed in vain. Empty arrays and "unavailable lists" must be distinguished here, so the parsing must be fidelity.
 */
function parseJsonValue(text) {
  if (typeof text !== "string") return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function textBlocks(result) {
  const content = Array.isArray(result?.content) ? result.content : [];
  return content
    .filter((block) => block?.type === "text" && typeof block.text === "string")
    .map((block) => block.text);
}

/** Extract structured receipts (top-level, structuredContent or action_outcome) from the MCP envelope. */
function receiptOf(result) {
  const candidates = [];
  if (result && typeof result === "object") candidates.push(result);
  if (result?.structuredContent && typeof result.structuredContent === "object") {
    candidates.push(result.structuredContent);
  }
  for (const text of textBlocks(result)) {
    const parsed = parseJsonRecord(text);
    if (!parsed) continue;
    candidates.push(parsed);
    if (parsed.action_outcome && typeof parsed.action_outcome === "object") {
      candidates.push(parsed.action_outcome);
    }
  }
  const merged = {};
  for (const candidate of candidates) {
    for (const key of [
      "state_id",
      "frame_id",
      "action_sent",
      "dispatch_status",
      "state_sync_status",
      "code",
      "reason",
      "snapshot_mode",
      "base_state_id",
    ]) {
      if (merged[key] === undefined && candidate[key] !== undefined) {
        merged[key] = candidate[key];
      }
    }
  }
  return merged;
}

/**
 * The real location of frame_id: The official CUA puts it in the `image_ref` text block adjacent to the image
 * (`{"image_ref":{"frame_id":...}}`) instead of the receipt top level. SDK reads both places,
 * Because image_ref is the issuing carrier of the precise raster contract.
 */
function frameIdOf(result) {
  const receipt = receiptOf(result);
  if (typeof receipt.frame_id === "string") return receipt.frame_id;
  for (const text of textBlocks(result)) {
    const parsed = parseJsonRecord(text);
    const id = parsed?.image_ref?.frame_id;
    if (typeof id === "string") return id;
  }
  return undefined;
}

function brokerErrorCodeOf(result) {
  for (const text of textBlocks(result)) {
    const parsed = parseJsonRecord(text);
    const code = parsed?.code ?? parsed?.error?.code;
    if (typeof code === "string") return code;
  }
  const receipt = receiptOf(result);
  return typeof receipt.code === "string" ? receipt.code : undefined;
}

function messageOf(result, fallback) {
  const texts = textBlocks(result);
  for (const text of texts) {
    const parsed = parseJsonRecord(text);
    if (typeof parsed?.message === "string" && parsed.message) return parsed.message;
  }
  const plain = texts.find((text) => text && !parseJsonRecord(text));
  return plain ?? texts[0] ?? fallback;
}

/**
 * Normalize the tool results into "void on success / throw error on failure".
 *
 * The mapping of possibly_sent is the only thing to be careful about here (documentation §5.2): v1 treats it as
 * isError=false adds a text prompt, the model often misses reading; v3 becomes reject and actionSent=true,
 * Force the model to observe before deciding, rather than blindly retrying a non-idempotent action that may have already landed.
 */
/**
 * Helper cold start not-ready envelope.
 *
 * Bug reason (2026-09-11 real machine): Helper is started lazily - the first call triggers pull-up, and at the same time the tool layer
 * Returns a **non-error** result, contained in a single text block
 *   {kind:"CUA_NOT_READY", reasonCode:"broker_not_accepting", retryable:true,
 *    message:"...is starting up... Retry the same tool call after a brief wait."}
 * This is a machine-readable contract deliberately designed by the producer (possibly_sent ⇒ retryable=false, never replay;
 * marker in transit ⇒ can be retried), the purpose is "the host does not have to parse the error string".
 *
 * The SDK knew nothing about it before: appStateOf only picked state_id/app/window/elements from JSON,
 * The not-ready payload does not match any key, so the entire signal is discarded and the model receives
 * "missing state_id, elements, app, window". Plus node_repl, each cell is brand new
 * Worker, every time it tries, it stops at the same moment of cold start, and the model can never go through it (on the real machine, it goes to request_access accordingly.
 * And use shell to troubleshoot the environment).
 */
const NOT_READY_KIND = "CUA_NOT_READY";
const NOT_READY_MAX_ATTEMPTS = 6;
const NOT_READY_BACKOFF_MS = [250, 500, 750, 1000, 1500];

function notReadyEnvelopeOf(result) {
  if (result?.isError === true) return undefined;
  for (const text of textBlocks(result)) {
    const parsed = parseJsonRecord(text);
    if (parsed?.kind === NOT_READY_KIND) return parsed;
  }
  return undefined;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assertOk(methodName, result) {
  const receipt = receiptOf(result);
  const isError = result?.isError === true;
  const dispatch = receipt.dispatch_status;
  const actionSent = receipt.action_sent === true;
  if (!isError && dispatch !== "possibly_sent") return receipt;
  const brokerCode = brokerErrorCodeOf(result);
  const code = isError
    ? (ERROR_CODE_BY_BROKER[brokerCode] ?? "INTERNAL")
    : "TIMEOUT";
  throw new ComputerUseError(
    messageOf(result, `${methodName} failed`),
    {
      code,
      actionSent: actionSent || dispatch === "possibly_sent",
      dispatchStatus: dispatch,
      details: { method: methodName, ...(brokerCode ? { brokerCode } : {}) },
    },
  );
}

// ──────────────────────────────────────────────────────── Target Binding

/**
 * number → element index, [x,y] → current raster pixel.
 *
 * Index by **Latest observation** analysis of this app (2026-09-12: The action is as follows
 * `set_value({app, elementIndex, value})`, the index identity is only app + index, not carried on wire
 * Evidence of "which observation this index belongs to"). So here we only send `{type:"element", index}`,
 * The app_ref that comes with the action describes the scope; the coordinates use the current frameId, and the model never needs to touch the frame_id.
 *
 * It still requires an observation first: without observation, there is no index at all, and automatic supplementary observation will "think the model is point A,
 * "Actually clicked B" becomes a silent error.
 */
function bindTarget(binding, target, what) {
  if (typeof target === "number") {
    if (!Number.isInteger(target) || target < 0) {
      throw new ComputerUseError(
        `${what} element index must be a non-negative integer (got ${target})`,
        { code: "INTERNAL" },
      );
    }
    if (!binding.stateId) {
      throw new ComputerUseError(
        // Bug reason(2026-09-12 Real machine): Here is the original binding.label Enter the code position ——
        // `Call await ${binding.label}.getAXState()`. label is the **display name**, used by the model
        // When getApp({pid: 2697}) is bound, it is "2697", so what is given is `await 2697.getAXState()`
        // This kind of syntax is illegal code; the same is true when binding Chinese names (`await map.getAXState()`).
        // The error report must either provide code that can be pasted directly, or describe it in prose, and cannot give a fake code.
        `${what} needs a fresh accessibility state before an element index can be resolved. ` +
          `Call getAXState() on the bound app first (the object getApp(...) returned), then act in the same cell.`,
        { code: "STALE_STATE", details: { need: "getAXState" } },
      );
    }
    return { type: "element", index: target };
  }
  if (Array.isArray(target) && target.length === 2) {
    const [x, y] = target;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) {
      throw new ComputerUseError(
        `${what} coordinate must be two non-negative integer pixels of the latest raster (got [${x}, ${y}])`,
        { code: "INTERNAL" },
      );
    }
    // It will no longer be rejected when this cell has not taken the grid.
    //
    // The coordinate target of the tool layer originally allows frame_id to be omitted - schemas/parseTarget.ts
    // `CoordinateTarget.frame_id` comment says "omitted targets bind inside the current
    // transport", frame-pixel-resolver's `bindFramePixelTarget` has also been explicit/
    // There are two ways to implicitly use `resolveLatestForAction()` (tied to the last available action of the session).
    // grid). So "must be in the same cell as the screenshot" is just a restriction imposed by throw here, and is never needed on the broker side.
    //
    // Cost (real machine 2026-09-14): node_repl Each cell is a new Worker, and the binding does not span cells, so
    // Each cell with key point coordinates must first take a screenshot. Before following the instructions on the model, please run into this error once, then take a screenshot and try again.
    // A round of white flowers. The model surface does not need the concept of frame vouchers: the coordinates are "pixels of the latest screenshot of the app window".
    // Just click on it as long as the session is active.
    //
    // Security remains unchanged after relaxation: frame expired/replaced/non-actionable, and app_ref is associated with the frame
    // The real owner is inconsistent (`frame_dispatch_identity_mismatch`), both are still fail-closed; a raster
    // It is not outdated, the broker will give "no actionable frame is available in this transport".
    return binding.frameId
      ? { type: "coordinate", frame_id: binding.frameId, x, y }
      : { type: "coordinate", x, y };
  }
  throw new ComputerUseError(
    `${what} target must be an element index (number) or a raster pixel ([x, y])`,
    { code: "INTERNAL" },
  );
}

/**
 * Should a string be regarded as bundle id or display name.
 *
 * Bug reason (2026-09-11 real machine): `app_ref` in the tool layer always treats **bare strings as bundle_id**
 * (transform of `schemas/appRef.ts`), so `getApp("Notes")` becomes
 * `{bundle_id:"Notes"}` - `list_apps` reports its `name` even if Notes is running
 * "Notes", still reports "app is not running and cannot be started in the background". And `{name:"Notes"}` is acceptable.
 * The model passes the display name as directed by SKILL, so it crashes here every time.
 *
 * Criteria for bundle id: contains dots, does not contain spaces and slashes (`com.apple.Notes`). The rest are displayed by name.
 * If the guess is wrong, the caller will use {@link alternateAppRef} to change the field and try again, so the criterion only affects the preferred order.
 * It doesn't affect whether it can be done or not.
 */
function looksLikeBundleId(target) {
  return target.includes(".") && !/[\s/]/u.test(target);
}

function appRefFor(target, windowId) {
  const field = looksLikeBundleId(target) ? "bundle_id" : "name";
  return { [field]: target, ...(windowId === undefined ? {} : { window_id: windowId }) };
}

function alternateAppRef(target, windowId) {
  const field = looksLikeBundleId(target) ? "name" : "bundle_id";
  return { [field]: target, ...(windowId === undefined ? {} : { window_id: windowId }) };
}

/** "Not running and cannot be started in the background" in the tool layer is a signal of app parsing failure, not any other fault. */
/**
 * Only matches the semantic core "target app is not running" and does not match the second half of the sentence.
 *
 * Root cause (2026-09-15, PixCodeArena 151 examples batch): The original match was
 * `target app is not running and could not be launched`, and the copywriting of producer has already been changed to
 * `target app is not running, and no installed application matched the ...`
 * (pixcode-cua's nativeAxSource.ts). A comma plus override makes the following alternateAppRef alternate query
 * **Never executed once** - The App could not parse and reported an error 47 times / 23 times in the batch. The model only sent a name query once and then gave up.
 * Similar to #29: the string is written once in two warehouses, and the changes on one side are unknown to the other.
 *
 * The prefix is ​​the semantic core of this error ("The target app is not running"), and the second half of the sentence is the part that evolves with the executable suggestions.
 * The sdk test on the z-code side pinned the current copy of the producer must still be hit here.
 */
function isAppNotFound(result) {
  if (!result?.isError) return false;
  return textBlocks(result).some((text) =>
    /target app is not running/u.test(text),
  );
}

const DIRECTIONS = new Set(["up", "down", "left", "right", "u", "d", "l", "r"]);
const LONG_DIRECTION = { u: "up", d: "down", l: "left", r: "right" };
const MOUSE_BUTTONS = { left: "left", right: "right", middle: "middle", l: "left", r: "right", m: "middle" };

// ────────────────────────────────────────────────────────── Show

/**
 * Observational methods reveal their results on their own.
 *
 * v1 Write this matter as a discipline in SKILL ("Each action cell must have an explicit
 * nodeRepl.write(state.text)"), if the model forgets, the entire observation will be lost. Discipline should have been borne by the SDK.
 * `{emit:false}` is reserved for situations where "you can use code to judge but don't want to pollute the context".
 */
function emitText(globals, text, options) {
  if (options?.emit === false) return;
  try {
    globals.nodeRepl?.write?.(text);
  } catch {
    // Failure to display cannot cause function calls to fail.
  }
}

function isFrameAuthorityText(value) {
  const parsed = parseJsonRecord(value);
  return Boolean(
    parsed && Object.keys(parsed).length === 1 && Object.hasOwn(parsed, "image_ref"),
  );
}

/**
 * Images and frame authority go to the host's structured sink, and text goes to write.
 * A successful text-only action does not produce any text - otherwise it will be combined with the observation results into two pieces of output.
 */
function projectToHost(globals, result, options) {
  const sink = globals.nodeRepl?.emitStructuredResult;
  if (typeof sink !== "function" || !result || !Array.isArray(result.content)) return;
  const raw = result.structuredContent;
  const structured = raw && typeof raw === "object" ? forDisplay(raw) : undefined;
  // The metadata used to stay only in structured fields, and it was also needed when the model read the content, and remained consistent with this screenshot.
  const metadataContent =
    options?.emit !== false && structured
      ? [{ type: "text", text: JSON.stringify(structured) }]
      : [];
  const media =
    options?.emit === false
      ? []
      : result.content.filter(
          (block) =>
            block?.type === "image" || (block?.type === "text" && isFrameAuthorityText(block.text)),
        );
  if (media.length > 0) {
    const { structuredContent: _raw, ...rest } = result;
    sink({
      ...rest,
      content: [...media, ...metadataContent],
      ...(structured ? { structuredContent: structured } : {}),
    });
    return;
  }
  if (result.isError === true) {
    sink(result);
    return;
  }
  const meta = result._meta && typeof result._meta === "object" ? result._meta : undefined;
  if (!meta && !structured) return;
  sink({
    content: metadataContent,
    ...(structured ? { structuredContent: structured } : {}),
    ...(meta ? { _meta: meta } : {}),
  });
}

/**
 * Structured payload delivered to the host: remove the full list of elements.
 *
 * Bug reason (2026-09-11 real machine): The `structuredContent` of the observation result contains the entire AX tree
 * An array of elements, the host attaches it to the MCP result, and the agent serializes it into a **model-visible** tool message.
 * When Notes is opened (26 notes, 180+ elements), a single node_repl output of 140KB is forced to disk, and the model can only
 * In turn, use the shell to grep your own tool results. The element table is pure repetition for the model: it reads the same time
 * Observe the rendered tree text, and the structured view is only used by the SDK inside the Worker.
 *
 * The only consumer on the host side is the tool result display panel (core’s result-display, 32KB upper limit).
 * So the small fields that can identify the status are retained here, and only `elements` is replaced with count and `text` is discarded (it is already in
 * content). Non-observable results (action receipts, etc.) have no elements and are passed through as they are.
 */
function forDisplay(structured) {
  if (!Array.isArray(structured.elements)) return structured;
  const { elements, text: _text, ...rest } = structured;
  return { ...rest, element_count: elements.length };
}

function imageBytesOf(result) {
  const content = Array.isArray(result?.content) ? result.content : [];
  const image = content.find((block) => block?.type === "image" && typeof block.data === "string");
  return image ? Uint8Array.from(Buffer.from(image.data, "base64")) : undefined;
}

/** Structured source of truth for AppState. If any item is missing, it will fail closed, preventing the model from getting undefined to guess. */
function appStateOf(methodName, result) {
  const structured =
    result?.structuredContent && typeof result.structuredContent === "object"
      ? result.structuredContent
      : {};
  const merged = { ...structured };
  for (const text of textBlocks(result)) {
    const parsed = parseJsonRecord(text);
    if (!parsed) continue;
    for (const key of ["state_id", "app", "window", "elements", "text", "snapshot_mode", "base_state_id"]) {
      if (merged[key] === undefined && parsed[key] !== undefined) merged[key] = parsed[key];
    }
  }
  if (merged.text === undefined) {
    const tree = textBlocks(result).find((text) => !parseJsonRecord(text));
    if (tree) merged.text = tree;
  }
  // Diagnostic (2026-09-11 real machine): This used to only say "Re-run the bootstrap and observe again".
  // The model did it twice, failed every time, then upgraded to request_access and used shell to check the environment - and afterwards
  // It is impossible to trace back from the transcript which field is missing, because this sentence is the only thing left in the result. What is missing must be written in the message,
  // Otherwise, the same fault cannot be self-healed or diagnosed.
  const missing = [
    typeof merged.state_id !== "string" ? "state_id" : null,
    Array.isArray(merged.elements) ? null : "elements",
    merged.app ? null : "app",
    merged.window ? null : "window",
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new ComputerUseError(
      `${methodName} returned no usable accessibility state: missing ${missing.join(", ")}. ` +
        "A hidden app with no open window can produce this, and re-observing will not change it. " +
        "Check listApps() for the app's state, or ask the user to open a window. " +
        "Do not infer a state_id from prose.",
      { code: "STRUCTURED_STATE_UNAVAILABLE", details: { method: methodName, missing } },
    );
  }
  return merged;
}

/**
 * Producer **informative text block** accompanying the observation (`[effect_evidence unchanged]`,
 * `[screenshot_blank]` etc.), except the tree text itself.
 *
 * Bug root cause (2026-09-17 real machine, session sess_8ec5bb22): producer is "AX accepted but the interface is byte-by-byte
 * "Unchanged" has specially created an evidence bit that has nothing to do with the control type, and it is sent as an independent text block in the observation response. and
 * node_repl This link throws it all away: `getAXState()` only returns `state.text` (= tree),
 * `emitText` only writes this paragraph, and the non-media branch of `projectToHost` clears `content` to `[]`.
 * Therefore, the model has zero awareness of "no response when clicked" - the three coordinate clicks in this session are all silent and ineffective, and the model can only rely on itself.
 * Diff two trees and finally connect the same failed path three times.
 *
 * Hang behind the tree text instead of opening another channel: the model often writes `{ emit: false }` and then filters it by itself and appends it to the return value
 * Both roads are covered. The same method getAXStateAndScreenshot has been used for a long time (`[screenshot unavailable: …]`).
 */
function advisoryTextOf(result, treeText) {
  const blocks = textBlocks(result).filter(
    (text) => text && text !== treeText && !parseJsonRecord(text) && !isFrameAuthorityText(text),
  );
  return blocks.length > 0 ? `\n${blocks.join("\n")}` : "";
}

// ─────────────────────────────────────────────────────────── First-time documentation

// ─────────────────────────────────────────────────────────── Target

/**
 * App/Window shared interaction surface - 12 public members of `Target`, signature frozen.
 * The number of additional members is 0 (zoom was removed from the review); PixCode’s additional capabilities are only present in the options bag.
 */
function createTarget(ctx, binding) {
  const { call, globals } = ctx;

  const observe = async (options, includeScreenshot, yieldsTree) => {
    // By default, delta (Helper's snapshot_mode) is used, and `disable_diffing` is forwarded when the whole tree is explicitly required.
    // The tool layer then translates it into broker's `force_full`. The field name must be consistent with the schema of get_app_state
    // Consistent: it's `.strict()` and inventing keys out of thin air will cause every observation to be unrecognized_keys
    // Fight back (2026-09-11 This is how the real machine exploded).
    const args = { app_ref: binding.appRef, include_screenshot: includeScreenshot };
    // Invariant: delta is only allowed if the baseline is a tree that the model has seen.
    //
    // Bug root cause (2026-09-13 real machine, session sess_04f97297): Helper’s diff baseline is
    // `snapshotCache.get(pid, window)` - "the last capture of this pid + window", no matter who the initiator is,
    // Have you seen the model? When getApp() is bound, it will do a **full but not displayed** observation (identity resolution, window verification,
    // Index baseline requires it), that capture becomes the baseline. So the first time the model getsAXState() is against a tree
    // Incrementing a tree that has never been seen before: Feishu spits out only 8 rows of 930 elements. AXMenuItem enabled is shaking, and the model can only
    // Explicitly pass disableDiffing every time to get the entire tree. node_repl Each cell is a new Worker, each cell
    // All have to getApp again, so this is not a case of "first observation", but happens in every cell.
    //
    // The screenshot-only observation also moves the Helper's baseline but does not give the tree text, so it clears treeSeen -
    // The rule is "After only taking screenshots to observe, you must first obtain the entire tree before relying on the accessibility index." This is enforced by the SDK rather than relying on the model to remember.
    if (yieldsTree === true && binding.treeSeen !== true) args.disable_diffing = true;
    if (options?.disableDiffing === true) args.disable_diffing = true;
    // yieldsTree=false (getScreenshot) does not give tree text - it is originally written in the comment of binding.treeSeen above
    // "You can't count yourself as the baseline either." The same principle holds true for the displacement ledger on the producer side: the tree is not displayed to the model
    // It cannot be counted as "seen by the model", otherwise the index displacement check will become a comparison between the current tree and the current tree (2026-09-15 probe measurement).
    if (yieldsTree !== true) args.tree_shown_to_model = false;
    const result = await call("get_app_state", args, options);
    assertOk("get_app_state", result);
    const state = appStateOf("get_app_state", result);
    binding.stateId = state.state_id;
    binding.treeSeen = yieldsTree === true;
    const frameId = frameIdOf(result);
    if (typeof frameId === "string") binding.frameId = frameId;
    return { state, result };
  };

  const act = async (methodName, args) => {
    const result = await call(methodName, args);
    assertOk(methodName, result);
    // Here, the original action is unconditionally `binding.stateId = undefined`, forcing the next index parsing to be re-observed.
    //
    // Why removed (2026-09-12):
    // 1. Fighting with our own documentation. The action example in the reference document at that time was click(42) followed by setValue(42).
    //    And this guard makes that kind of writing inevitably fail. The model on the real machine is written exactly according to the document click(9); setValue(9, ...),
    //    Then it was rejected and two cells were burned (one was re-observed and the other was redone).
    // 2. The model surface does not require a freshness certificate: set_value({app, elementIndex, value}) without
    //    Fields such as stateId/stale/generation; failure should be passively determined by the side holding the native element ——
    //    First try to retrieve elements by characteristics, and only report errors if the retrieval is ambiguous/failed.
    // 3. This guard has no information support: the SDK only knows that "an action has occurred", but does not know whether the UI has changed or what it is.
    //    The element is still there. What we really know is that the Helper - the index is frozen into the native token at the time of observation,
    //    When an element disappears it is inherently fail-closed.
    //
    // Therefore, the frozen mapping + Helper side verification is retained and is no longer rejected in advance on the client side.
  };

  return {
    async getAXState(options) {
      const { state, result } = await observe(options, false, true);
      // The producer's informative blocks (effect_evidence / screenshot_blank) must follow the tree,
      // Otherwise this link will lose them all - see the root cause comment for advisoryTextOf.
      const text = `${state.text}${advisoryTextOf(result, state.text)}`;
      emitText(globals, text, options);
      return text;
    },

    async getScreenshot(options) {
      // yieldsTree=false: Only takes screenshots without giving tree text, so it does not force the entire tree, nor can it count itself as the baseline.
      const { state, result } = await observe(options, true, false);
      const bytes = imageBytesOf(result);
      if (!bytes) {
        throw new ComputerUseError(
          // Wording discipline (2026-09-11 Zhenji): Here we used to write "raise the window and retry",
          // That is to directly teach the model to grab the user's focus - the background screenshot can be obtained (the negative coordinate secondary screen window is available for actual measurement).
          //
          // The really common cause is that the application is hidden (⌘H): macOS does not render hidden windows, before and after the Helper
          // Surface fingerprints are bound to be inconsistent, and the grid is fail-closed. Retrying at this point will never succeed. If the model only sees
          // A "Screenshot unavailable" without information will circle around and escalate (history escalated to grab the spotlight,
          // Later upgraded to request_access + shell troubleshooting). So take the reason given by producer,
          // And point back to a real walkable AX path - the accessibility of hidden windows is not affected at all.
          `Screenshot unavailable for ${binding.label}` +
            (state.non_actionable_reason ? ` (${state.non_actionable_reason})` : "") +
            (state.screenshot_blank ? " (the captured raster was blank)" : "") +
            ". The accessibility tree still works on a hidden or unrendered window: use " +
            "getAXState() and act on element indices. Do not activate the app; ask the user " +
            "to unhide the window if pixels are genuinely required.",
          { code: "ELEMENT_UNAVAILABLE", details: { app: binding.label } },
        );
      }
      return bytes;
    },

    async getAXStateAndScreenshot(options) {
      const { state, result } = await observe(options, true, true);
      const screenshot = imageBytesOf(result);
      // Silent picture loss is the last similar defect in this round (in the past, when screenshot===null, return {state} directly.
      // Not a word). The model on the real machine inferred from "no pictures received" that "no screenshots"
      // Postback (the window is on the secondary monitor, the coordinates are negative)", and then grabs the user's focus - the amount of information it gets is zero.
      // So I can only guess. If you requested pixels but did not get them, you must explain why and whether it is useful to try again.
      const note =
        screenshot || !state.non_actionable_reason
          ? ""
          : `\n[screenshot unavailable: ${state.non_actionable_reason}]` +
            " A hidden or minimized window produces this persistently, so re-observing will not" +
            " help. The accessibility tree above is complete — act on element indices. Do not" +
            " activate the app.";
      const text = `${state.text}${advisoryTextOf(result, state.text)}`;
      emitText(globals, `${text}${note}`, options);
      return screenshot ? { state: text, screenshot } : { state: text };
    },

    async paste(text, options) {
      if (typeof text !== "string") {
        throw new ComputerUseError("paste requires text", { code: "INTERNAL" });
      }
      await act("paste", {
        app_ref: binding.appRef,
        text,
        format: options?.format ?? "text",
      });
    },

    async click(target, options) {
      const bound = bindTarget(binding, target, "click");
      const button = options?.mouseButton ? MOUSE_BUTTONS[options.mouseButton] : "left";
      if (!button) {
        throw new ComputerUseError(
          `click mouseButton must be left, right or middle (got ${options.mouseButton})`,
          { code: "INTERNAL" },
        );
      }
      await act("left_click", {
        target: bound,
        // Index scope: The element target no longer carries state_id, and app_ref explains "parse according to the latest observation of which app".
        // Without it, the index in a multi-app session will fall back to the "global last observation", which may belong to another app.
        app_ref: binding.appRef,
        mouse_button: button,
        click_count: options?.clickCount ?? 1,
        ...(options?.modifiers ? { modifiers: options.modifiers } : {}),
        ...(options?.strategy ? { strategy: options.strategy } : {}),
      });
    },

    async drag(from, to, options) {
      await act("left_click_drag", {
        from_target: bindTarget(binding, from, "drag from"),
        to: bindTarget(binding, to, "drag to"),
        app_ref: binding.appRef,
        ...(options?.modifiers ? { modifiers: options.modifiers } : {}),
        // Bug reason (2026-10-27): The document DragOptions declares strategy, broker’s drag
        // The handler has also pressed strategy==="event" to skip the background intermediate level and go to the foreground SendInput, but
        // Previously, the SDK only transparently transmitted modifiers - if the caller explicitly selected the event, it would be silently swallowed as auto.
        // Drag and drop from SDK layer is not reachable. Same shape and transparent transmission as click/pressKey/scroll.
        ...(options?.strategy ? { strategy: options.strategy } : {}),
      });
    },

    async pressKey(key, options) {
      if (typeof key !== "string" || !key.trim()) {
        throw new ComputerUseError("pressKey requires a key or chord", { code: "INTERNAL" });
      }
      await act("key", {
        text: normalizeKeyChord(key, ctx.platform),
        app_ref: binding.appRef,
        ...(options?.holdSeconds !== undefined ? { hold_seconds: options.holdSeconds } : {}),
        ...(options?.strategy ? { strategy: options.strategy } : {}),
      });
    },

    async scroll(target, direction, pages, options) {
      const dir = typeof direction === "string" ? direction.trim().toLowerCase() : "";
      if (!DIRECTIONS.has(dir)) {
        throw new ComputerUseError(
          `scroll direction must be up, down, left or right (got ${direction})`,
          { code: "INTERNAL" },
        );
      }
      await act("scroll", {
        target: bindTarget(binding, target, "scroll"),
        app_ref: binding.appRef,
        scroll_direction: LONG_DIRECTION[dir] ?? dir,
        scroll_amount: pages === undefined ? 1 : pages,
        ...(options?.strategy ? { strategy: options.strategy } : {}),
      });
    },

    async selectText(elementIndex, text, options) {
      const bound = bindTarget(binding, elementIndex, "selectText");
      // Signatures are matched by content (pass the text to be selected). range is calculated locally by the SDK on the observed element value,
      // No additional broker round-trip is required: the value is just in the structured result of the last getAXState.
      const range = resolveTextRange(binding, elementIndex, text, options);
      await act("select_text", { target: bound, app_ref: binding.appRef, text_range: range });
    },

    async setValue(elementIndex, value) {
      if (typeof value !== "string") {
        throw new ComputerUseError("setValue requires a string value", { code: "INTERNAL" });
      }
      await act("set_value", {
        target: bindTarget(binding, elementIndex, "setValue"),
        app_ref: binding.appRef,
        value,
      });
    },

    async typeText(text) {
      if (typeof text !== "string") {
        throw new ComputerUseError("typeText requires text", { code: "INTERNAL" });
      }
      await act("type", { text, app_ref: binding.appRef });
    },

    async performSecondaryAction(elementIndex, action) {
      if (typeof action !== "string" || !action.trim()) {
        throw new ComputerUseError(
          "performSecondaryAction requires an action advertised by the element; do not guess one",
          { code: "ACTION_UNAVAILABLE" },
        );
      }
      await act("perform_action", {
        target: bindTarget(binding, elementIndex, "performSecondaryAction"),
        app_ref: binding.appRef,
        action,
      });
    },
  };
}

/**
 * Position by content [start, length].
 *
 * `prefix` / `suffix` are used to disambiguate repeated matches; `selectionType` collapses the selection to the cursor position.
 * When the match is not unique, NOT_SELECTABLE is thrown and the number of candidates is reported - silently picking the first one will cause the model to be edited at the wrong position.
 */
function resolveTextRange(binding, elementIndex, text, options) {
  if (text && typeof text === "object" && Number.isInteger(text.start)) {
    return [text.start, text.length ?? 0];
  }
  if (typeof text !== "string" || text.length === 0) {
    throw new ComputerUseError("selectText requires the text to locate", { code: "INTERNAL" });
  }
  const element = binding.elements?.[elementIndex];
  const value = typeof element?.value === "string" ? element.value : undefined;
  if (value === undefined) {
    throw new ComputerUseError(
      `selectText cannot locate text in element ${elementIndex}: the latest accessibility state exposed no value for it. Observe again, or use a range { start, length }.`,
      { code: "NOT_SELECTABLE", details: { elementIndex } },
    );
  }
  const needle = `${options?.prefix ?? ""}${text}${options?.suffix ?? ""}`;
  const hits = [];
  for (let at = value.indexOf(needle); at !== -1; at = value.indexOf(needle, at + 1)) {
    hits.push(at);
  }
  if (hits.length === 0) {
    throw new ComputerUseError(
      `selectText found no occurrence of the requested text in element ${elementIndex}`,
      { code: "NOT_SELECTABLE", details: { elementIndex } },
    );
  }
  if (hits.length > 1) {
    throw new ComputerUseError(
      `selectText matched ${hits.length} occurrences in element ${elementIndex}; disambiguate with prefix/suffix`,
      { code: "NOT_SELECTABLE", details: { elementIndex, matches: hits.length } },
    );
  }
  const start = hits[0] + (options?.prefix?.length ?? 0);
  const selectionType = options?.selectionType ?? "text";
  if (selectionType === "cursor_before") return [start, 0];
  if (selectionType === "cursor_after") return [start + text.length, 0];
  return [start, text.length];
}

/**
 * Key alias normalization: accept xdotool / X keysym writing method (most model priors are written in this way),
 * Outputs PixCode's internal token collection. Only the input side is compatible, and the cross-platform modifier key rules will not be changed.
 * (macOS cmd, Linux/Windows ctrl).
 */
const KEY_ALIASES = Object.freeze({
  return: "return", enter: "return", kp_enter: "return",
  control_l: "ctrl", control_r: "ctrl", control: "ctrl", ctrl: "ctrl",
  alt_l: "alt", alt_r: "alt", meta_l: "alt", alt: "alt",
  shift_l: "shift", shift_r: "shift", shift: "shift",
  escape: "esc", esc: "esc",
  prior: "pageup", next: "pagedown",
  // There has been greater: ">"——Output ">" has never passed the tool layer whitelist (this is true before and after S2), which is end-to-end
  // Dead path, and will force the combined contract test (sdk-key-chord-contract.node-test.mjs) to open
  // Exemption port, so removed. When you need to output ">", you should first add this token to the tool layer canonical.
  period: ".", comma: ",", slash: "/", minus: "-", equal: "=",
});

function normalizeKeyChord(chord, platform) {
  return chord
    .split("+")
    .map((raw) => {
      const token = raw.trim();
      const lower = token.toLowerCase();
      if (lower === "super_l" || lower === "super_r" || lower === "super") {
        return platform === "darwin" ? "cmd" : platform === "win32" ? "win" : "super";
      }
      return KEY_ALIASES[lower] ?? token;
    })
    .filter(Boolean)
    .join("+");
}

// ──────────────────────────────────────────────────────────── Assembly

export async function setupComputerUseRuntime({ globals }) {
  const bridge = globals[BRIDGE_SYMBOL];
  if (!bridge || typeof bridge !== "object" || typeof bridge.call !== "function") {
    throw new Error(
      "Computer Use runtime bridge is unavailable. Use Computer Use from a PixCode desktop or shared-host session.",
    );
  }
  bridge.assertAvailable?.();

  const platform = globals.process?.platform ?? process.platform;

  const call = async (methodName, args, options) => {
    // not-ready is a normal step in Helper cold start, not a failure: the payload explicitly requires "wait and try again with the same
    // Call ". Retry only if retryable is true - the action of possibly_sent is never replayed (see constant comment).
    for (let attempt = 0; ; attempt += 1) {
      bridge.assertAvailable?.();
      const result = await bridge.call(methodName, args ?? {});
      const notReady = notReadyEnvelopeOf(result);
      if (!notReady) {
        // Display is controlled by the SDK's emit and cannot be inferred using the producer's index accounting flag.
        projectToHost(globals, result, options);
        return result;
      }
      if (notReady.retryable !== true || attempt >= NOT_READY_MAX_ATTEMPTS - 1) {
        // Cannot retry, or has reached the upper limit: give the producer's own words and reasonCode to the model,
        // Don't replace it with a generic sentence (that's where the problem happened again and again today).
        throw new ComputerUseError(
          `${methodName}: ${notReady.message ?? "Computer Use is not ready."}`,
          {
            code: notReady.retryable === true ? "TIMEOUT" : "CONTROLLER_BUSY",
            details: {
              method: methodName,
              reasonCode: notReady.reasonCode,
              retryable: notReady.retryable === true,
              attempts: attempt + 1,
            },
          },
        );
      }
      await sleep(NOT_READY_BACKOFF_MS[Math.min(attempt, NOT_READY_BACKOFF_MS.length - 1)]);
    }
  };

  const ctx = { call, globals, platform };

  /** The view of each binding target within the Worker; the true identity across cells is held by the session of the shared host. */
  const createBinding = (label, appRef) => ({
    label,
    appRef,
    stateId: undefined,
    frameId: undefined,
    elements: undefined,
    // Whether the baseline of delta is the tree that the model has **seen**. See createTarget's observe().
    treeSeen: false,
  });

  const bindApp = async (target, windowId) => {
    let objectRef;
    let label = typeof target === "string" ? target : "";
    // Also accepts tool layer app_ref objects. SKILL Place the binding surface and escape port side by side, and the model learns
    // `{bundle_id: ...}` will then naturally be passed to getApp (2026-09-11 This is what the real machine is like,
    // Hit "getApp requires an app display name or bundle id"). There is no ambiguity in object form,
    // Transmitting directly saves a round trip rather than sending it back for rewriting.
    if (target && typeof target === "object" && !Array.isArray(target)) {
      const direct = windowId === undefined ? { ...target } : { ...target, window_id: windowId };
      if (
        typeof direct.name !== "string" &&
        typeof direct.bundle_id !== "string" &&
        typeof direct.pid !== "number"
      ) {
        throw new ComputerUseError(
          "getApp needs an app display name, a bundle id, or {name|bundle_id|pid}",
          { code: "INVALID_APP" },
        );
      }
      objectRef = direct;
      label = String(direct.name ?? direct.bundle_id ?? direct.pid);
    } else if (typeof target !== "string" || !target.trim()) {
      throw new ComputerUseError(
        "getApp needs an app display name, a bundle id, or {name|bundle_id|pid}",
        { code: "INVALID_APP" },
      );
    }
    let appRef = objectRef ?? appRefFor(target, windowId);
    const binding = createBinding(label, appRef);
    const app = createTarget(ctx, binding);
    // Only the identity is resolved during binding, and the observation results remain in the host channel.
    let result = await call("get_app_state", {
      app_ref: appRef,
      include_screenshot: false,
      disable_diffing: true,
      // This tree is not shown to the model (the comment below line 981 explains why), so it cannot be counted
      // "The tree the model has seen." Consequences of non-standard (2026-09-15 probe actual measurement): Index displacement check takes the current tree
      // Compared with the current tree, it must be consistent, and the protection of silently clicking on the wrong element is completely invalid.
      tree_shown_to_model: false,
    }, { emit: false });
    if (isAppNotFound(result) && objectRef === undefined) {
      // Only strings require field guessing; the object shape is explicit, and it's the caller who guesses wrong, not us.
      const alternate = alternateAppRef(target, windowId);
      if (alternate) {
        appRef = alternate;
        binding.appRef = alternate;
        result = await call("get_app_state", {
          app_ref: alternate,
          include_screenshot: false,
          disable_diffing: true,
          tree_shown_to_model: false,
        }, { emit: false });
      }
    }
    assertOk("get_app_state", result);
    const state = appStateOf("get_app_state", result);
    binding.stateId = state.state_id;
    binding.elements = state.elements;
    // After the binding is successful, the app_ref is converged into the parsed identity, and the original string given by the model is no longer used.
    //
    // Bug reason(2026-09-12 Real machine): model writing `getApp("map")`(Maps Chinese local pseudonym). Observation successful
    // ——capture_app If the active application cannot be found by name, it will transparently pull up the branch. The LaunchServices lookup table there can
    // "Map" resolves to com.apple.Maps. But the subsequent pressKey in the same cell fails:
    //   press_key_to_app: app_ref did not resolve to a unique live application
    // Because the name field of Maps in the active application list is "Maps" in English, {name:"map"} matches zero rows, and the keyboard path
    // Apply strict matching only by activity. The observation path is tolerant, the input path is strict, and the two sides bifurcate.
    //
    // The observation results already contain the resolved identity (state.app.pid/bundle_id), which was previously useless. After convergence
    // Localized names, ambiguous names, and case differences are only resolved once at the first hop, and unambiguous identities are obtained in all subsequent paths.
    // Both fields are provided: pid is accurate (processes in the same cell will not change), and bundle_id is used for cross-checking the identity on the broker side.
    // window_id must be retained if bound - it determines the synthetic-focus session of the macOS background keyboard.
    const resolvedPid = typeof state.app?.pid === "number" ? state.app.pid : undefined;
    const resolvedBundleId =
      typeof state.app?.bundle_id === "string" && state.app.bundle_id.trim()
        ? state.app.bundle_id
        : undefined;
    if (resolvedPid !== undefined || resolvedBundleId !== undefined) {
      const boundWindowId =
        typeof appRef?.window_id === "number" ? { window_id: appRef.window_id } : {};
      appRef = {
        ...(resolvedPid !== undefined ? { pid: resolvedPid } : {}),
        ...(resolvedBundleId !== undefined ? { bundle_id: resolvedBundleId } : {}),
        ...boundWindowId,
      };
      binding.appRef = appRef;
    }
    // The criterion is taken from the final appRef, not the positional parameter windowId.
    //
    // Bug root cause (2026-09-17 review): Originally written here `windowId !== undefined`, only recognized
    // The positional parameter form of getWindow(target, id). And `getApp({pid, window_id})` can also pin the window
    // (objectRef is passed through directly, see direct above). When taking that path, windowId is always undefined.
    // So this fail-closed was completely skipped: the Helper was silently demoted to the front window and only replied with a note.
    // The model continues to operate on the wrong window. Both nailing methods must be calibrated in the same set.
    const boundWindow = typeof appRef?.window_id === "number" ? appRef.window_id : windowId;
    if (boundWindow !== undefined && state.window?.window_id_fallback === true) {
      // The current situation will be silently downgraded to the front window and only a note will be replied. It is very easy to read the model and continue the operation in the wrong window.
      throw new ComputerUseError(
        `Window ${boundWindow} of ${label} could not be resolved; the Helper fell back to the frontmost window. Call agent.computerUse.computer.list_windows to pick a fresh window_id.`,
        { code: "STALE_STATE", details: { app: label, windowId: boundWindow } },
      );
    }
    // getApp does not display status (2026-09-13). It still makes an observation - identity resolution, window verification and index resolution
    // The baseline wants it - but no longer writes that tree to the output.
    //
    // Root cause: "getApp automatically outputs results" is only cost-effective when the kernel is **persistent** - `const app = await
    // cua.getApp(...)` survives across cells, and getApp is only called once in a session. That display indeed saves a separate observation.
    // Each cell of PixCode's node_repl is a new Worker, and the binding does not span cells, so each cell must be re-created.
    // getApp**, that "show by the way" changed from "saving a round trip at one time" to "each cell has one more tree that is destined to be invalid".
    //
    // The cost is not just tokens. Real machine test (session sess_f14c07fd): 5 out of 8 cells produce two trees.
    // 36% of tool output (43902/120854 characters) is preorder tree directly overwritten by subsequent observations of the same cell; even worse
    // The same `[35]` points to two different elements in the output of a cell (the 79 elements that appear first in the tree are
    // `genericelement Yanbao Maquanying Homeland`, which appears later in the 105 element tree.
    // `button Tsinghua University`), and **only the last one** is really used for index analysis, but the output is
    // There are no markings stating this. If you make a reading error, you will click on an irrelevant element, and no error will be reported - that index is valid in the old tree.
    //
    // If you want to see the status, explicitly getAXState(), consistent with other observation methods.
    //
    // Structured elements view. Target's public observation method only provides strings, but the model is written in code, within a single cell
    // "Observe → Find Element → Action" can save a round trip; the tree is pruned according to priority (targeting/format.ts
    // `indices are sparse` annotation), it is also the only way for the model to get the hidden element index. Therefore it has been
    // Raised as **documented member** (Keyboard section of SKILL + API section of docs/computer-use.md),
    // Keep enumerable:false just to avoid entering Object.keys - R2's "Target additional member is 0"
    // I'm talking about the frozen **enumerable** public side, not the prohibition of named escape hatches.
    Object.defineProperty(app, "elements", {
      enumerable: false,
      value: async () => {
        // Different from getScreenshot (amended on 2026-10-25): return value (element table including index)
        // The JS written by the model is returned - els[3].index directly enters the click parameter. This table is the model.
        // Select the information source of the target to constitute "model visible". 2026-09-16 The reviewer clicked "Don't emit" to send it
        // and bindApp/getScreenshot are marked false across the board, covering up the essential differences (those two
        // The return value does not contain trees); the real consequence of false is that only older trees remain in the displacement ledger, and the model uses
        // When the fresh index of elements() is clicked, the old tree is compared with the new tree, element_index_shifted
        // False positive (true displacement cannot be stopped at the same time). After accounting, the producer ledger is consistent with what is actually seen in the model.
        //
        // The diff baseline problem is not affected: binding.treeSeen is still cleared (treeSeen manages emit
        // The whole tree commitment of the display screen is orthogonal to accounting), getAXState will still force the whole tree next time.
        const fresh = appStateOf(
          "get_app_state",
          await call("get_app_state", { app_ref: appRef, tree_shown_to_model: true }, { emit: false }),
        );
        binding.stateId = fresh.state_id;
        binding.elements = fresh.elements;
        binding.treeSeen = false;
        return fresh.elements;
      },
    });
    return app;
  };

  const inventory = async (options) => {
    const result = await call("list_apps", {}, options);
    assertOk("list_apps", result);
    const apps = [];
    for (const text of textBlocks(result)) {
      const parsed = parseJsonValue(text);
      if (Array.isArray(parsed?.apps)) apps.push(...parsed.apps);
      else if (Array.isArray(parsed)) apps.push(...parsed);
    }
    const state = { apps };
    emitText(globals, JSON.stringify(state, null, 2), options);
    return state;
  };

  // `cua.computer` – platform-specific escape port, exposing additional platform-specific computer APIs.
  // The content is the 14 surviving tools, and the input schema is retained verbatim.
  //
  // Return value **Unsealing** (2026-09-16): The MCP envelope was returned as it was before, so the model got
  // `{content:[{type:"text",text:"[...]"}],_meta:{…}}`, you have to use `JSON.parse(r.content[0].text)` yourself.
  // Real machine price (list_windows): There are only 1723 (35%) payloads in 4964 characters, and the other 65% are envelopes and
  // The app icon in `_meta` is base64 (upper limit 24KiB ⇒ base64 worst ~32KiB). And `_meta` is by design
  // It is **host-only** (target-app-display design document: host-only, "stripped before handlers"
  // observe responses"), projectToHost has sent it to the host for display separately - so the leak to the model is
  // Contract violation, not contract choice. Even the example in the design document itself is written as `wins[1].window_id` (treat it as a naked array),
  // It can be seen that "retaining the envelope" is never a behavior that anyone relies on; full warehouse grep also confirms zero consumers.
  const unwrapEnvelope = (result) => {
    if (result === null || typeof result !== "object") return result;
    if (!Array.isArray(result.content)) return result;
    // The new compact metadata copy has been exposed by the host, which is excluded when unwrapping to preserve the return type of the single payload call.
    const metadataText =
      result.structuredContent && JSON.stringify(forDisplay(result.structuredContent));
    const content =
      result.content.length > 1 && typeof metadataText === "string"
        ? result.content.filter((block) => block?.type !== "text" || block.text !== metadataText)
        : result.content;
    const textBlocks = content.filter(
      (block) => block && block.type === "text" && typeof block.text === "string",
    );
    // Only unblock in the clear form of "single text block"; multiple blocks/images, etc. will be returned as they are.
    // Avoid guessing a shape we don't recognize as a naked value.
    if (textBlocks.length !== 1 || content.length !== 1) return result;
    const text = textBlocks[0].text;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  };
  const computer = Object.create(null);
  Object.defineProperty(computer, "target", {
    enumerable: true,
    value: platform === "darwin" ? "mac" : platform === "win32" ? "windows" : "linux",
  });
  const excluded = new Set(PLATFORM_EXCLUDED_METHODS[platform] ?? []);
  for (const methodName of COMPUTER_METHOD_NAMES) {
    if (excluded.has(methodName)) continue;
    Object.defineProperty(computer, methodName, {
      enumerable: true,
      value: async (args = {}) => unwrapEnvelope(await call(methodName, args)),
    });
  }

  const cua = {
    async getState(options) {
      return await inventory(options);
    },
    async getApp(target) {
      return await bindApp(target);
    },
    async listApps(options) {
      return (await inventory(options)).apps;
    },
    computer: Object.freeze(computer),
    async requestAccess(capabilities) {
      const result = await call("request_access", capabilities ? { capabilities } : {});
      assertOk("request_access", result);
      const texts = textBlocks(result);
      return parseJsonRecord(texts[0]) ?? { ready: true };
    },
    async stop(reason) {
      const result = await call("stop_computer_control", reason ? { reason } : {});
      assertOk("stop_computer_control", result);
    },
  };
  // Undocumented member: window binding. Window addressing varies greatly between platforms (some platforms have no window addressing, and some have a complete set of
  // Addressed by Window object), the three PixCode platforms are named uniformly, and the public surface is not divided according to the platform.
  // So window addressing is left at the escape port + this undocumented entry.
  Object.defineProperty(cua, "getWindow", {
    enumerable: false,
    value: async (target, windowId) => await bindApp(target, windowId),
  });

  // The entry point is `agent.computerUse` (PixCode’s own namespace convention, consistent with agent.documentation/
  // agent.browsers), does not inject the bare `cua` global.
  // The tiled 14 tools are under `agent.computerUse.computer.*` (COMPUTER_METHOD_NAMES).
  const agent = (globals.agent ??= {});
  agent.computerUse = cua;

  const previousDocumentation = agent.documentation;
  const previousGet =
    previousDocumentation && typeof previousDocumentation.get === "function"
      ? previousDocumentation.get.bind(previousDocumentation)
      : undefined;
  agent.documentation = Object.freeze({
    get: async (name) => {
      // The document loader for Browser Use must be forwarded unchanged - CUA only recognizes its own name.
      if (name !== "computer-use") {
        if (previousGet) return await previousGet(name);
        throw new Error(`Unknown documentation entry: ${name}`);
      }
      if (typeof bridge.documentationRoot !== "string") {
        throw new Error("Computer Use documentation is unavailable");
      }
      return await readFile(join(bridge.documentationRoot, "computer-use.md"), "utf8");
    },
  });

  return cua;
}

export { COMPUTER_METHOD_NAMES, PLATFORM_EXCLUDED_METHODS, ComputerUseError, normalizeKeyChord, KEY_ALIASES };
