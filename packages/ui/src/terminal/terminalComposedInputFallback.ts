import type { Terminal } from "@xterm/xterm";

/** Mobile 229 input is submitted by native input events to avoid competition with xterm's timed textarea reading. */
export function attachTerminalMobileInput(term: Terminal, isWindowsDesktop: boolean) {
  const root = term.element;
  const textarea = term.textarea;
  const mobile =
    /Android|iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isWindowsDesktop || !mobile || !root || !textarea)
    return { handleKeyEvent: () => true, dispose() {} };

  let ownsInput = false;
  let composition: "idle" | "active" | "committing" = "idle";
  const reset = () => {
    ownsInput = false;
  };
  const handleKeyEvent = (event: KeyboardEvent) => {
    // Keypress with characters will be sent by xterm; hand over the transaction to avoid subsequent line feed input and sending a carriage return.
    if (event.type === "keypress" && (event.charCode || event.which)) reset();
    if (event.type !== "keydown") return true;
    ownsInput =
      event.keyCode === 229 &&
      !event.isComposing &&
      composition === "idle" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey;
    // The keyDownSeen of xterm is reserved for deduplication of the original input after compositionend;
    // Only prevents 229 from starting a scheduled read. The corresponding common input is submitted exclusively in the capture below.
    // Without preventDefault, retain the browser's native behavior of updating the textarea.
    return !ownsInput;
  };
  const submit = (event: Event, text: string) => {
    ownsInput = false;
    event.stopPropagation();
    textarea.value = "";
    // Reuse the only write link of onData, and still use the current PTY connection after keep-alive and re-hang.
    term.input(text, true);
  };
  const onInput = (event: Event) => {
    const input = event as InputEvent;
    if (event.target !== textarea || !ownsInput || composition !== "idle" || input.isComposing)
      return;
    if (input.inputType === "insertText" && input.data) submit(event, input.data);
    // The mobile carriage return may only be 229 + insertLineBreak; after taking over 229, the carriage return semantics must be completed here.
    else if (input.inputType === "insertLineBreak") submit(event, "\r");
    else if (input.inputType === "deleteContentBackward") submit(event, "\x7f");
    else if (input.inputType === "deleteContentForward") submit(event, "\x1b[3~");
    else reset();
  };
  const onBeforeInput = (event: Event) => {
    const input = event as InputEvent;
    if (event.target !== textarea || !ownsInput || composition !== "idle" || input.isComposing)
      return;
    // Submitted text does not remain in hidden textarea; native deletion of empty textarea may have no input,
    // Therefore, consume and delete beforeinput to avoid swallowing the terminal backspace.
    if (input.inputType === "deleteContentBackward" || input.inputType === "deleteContentForward") {
      event.preventDefault();
      submit(event, input.inputType === "deleteContentBackward" ? "\x7f" : "\x1b[3~");
    }
  };
  const onCompositionStart = () => {
    composition = "active";
    reset();
  };
  const onCompositionEnd = (event: CompositionEvent) => {
    // xterm reads the textarea on the next pass of compositionend. It is still issued by onData before
    // The original combination link holds the input to avoid the subsequent 229 characters from clearing the uncommitted Chinese.
    composition = event.data ? "committing" : "idle";
  };
  const compositionCommit = term.onData((data) => {
    // The status query of PTY will also be answered through onData, and the ESC control response cannot be submitted as Chinese.
    if (composition === "committing" && getPlainTerminalInputText(data)) composition = "idle";
  });
  root.addEventListener("beforeinput", onBeforeInput, true);
  root.addEventListener("input", onInput, true);
  textarea.addEventListener("compositionstart", onCompositionStart);
  textarea.addEventListener("compositionend", onCompositionEnd);
  textarea.addEventListener("blur", reset);
  textarea.addEventListener("paste", reset);
  return {
    handleKeyEvent,
    dispose() {
      compositionCommit.dispose();
      root.removeEventListener("beforeinput", onBeforeInput, true);
      root.removeEventListener("input", onInput, true);
      textarea.removeEventListener("compositionstart", onCompositionStart);
      textarea.removeEventListener("compositionend", onCompositionEnd);
      textarea.removeEventListener("blur", reset);
      textarea.removeEventListener("paste", reset);
    },
  };
}

export interface PendingTerminalInputFallback {
  handled: boolean;
  text: string;
}

export interface TerminalInputFallbackKeydownCandidate {
  kind: "text" | "imeCommit";
  text: string | null;
  eventTimeStamp: number;
  recordedAt: number;
}

export interface TerminalInputFallbackHandledData {
  consumed: boolean;
  data: string;
  keydownEventTimeStamp: number;
  kind: "text" | "imeCommit" | "recentData";
  recordedAt: number;
}

export function createPendingTerminalInputFallback(text: string): PendingTerminalInputFallback {
  return {
    handled: false,
    text,
  };
}

function isPlainTerminalInputData(data: string): boolean {
  // Control inputs such as the arrow keys produce an ESC sequence, such as "\x1b[D".
  // Ordinary characters in these sequences cannot participate in composed input back-up matching, otherwise the real text to be filled may be misjudged as processed.
  return Array.from(data).every((char) => {
    const code = char.codePointAt(0);
    return code !== undefined && code >= 0x20 && code !== 0x7f;
  });
}

function getPlainTerminalInputText(data: string): string | null {
  if (data.includes("\u001b")) {
    return null;
  }

  let text = "";
  for (const char of Array.from(data)) {
    const code = char.codePointAt(0);
    if (code !== undefined && code >= 0x20 && code !== 0x7f) {
      text += char;
    }
  }

  return text.length > 0 ? text : null;
}

function getHandledFallbackData(params: {
  candidate: TerminalInputFallbackKeydownCandidate;
  data: string;
}): string | null {
  if (params.candidate.kind === "imeCommit") {
    // When Sogou and other three-way input methods use Enter to submit candidate words, xterm's onData may convert Chinese and
    // Enter controls are merged into the same chunk (e.g. "Chinese\r"). Determining the entire chunk as non-plain will make
    // The subsequent textarea input writes Chinese again; here only the printable text is extracted from the IME submission key path.
    return getPlainTerminalInputText(params.data);
  }

  if (!isPlainTerminalInputData(params.data) || params.candidate.text !== params.data) {
    return null;
  }

  return params.data;
}

export function createTerminalInputFallbackKeydownCandidate(params: {
  eventTimeStamp: number;
  key: string;
  now: number;
}): TerminalInputFallbackKeydownCandidate | null {
  if (params.key === "Enter" || params.key === "Process") {
    // Third-party Chinese input methods such as Sogou commonly use Enter/Process to submit candidate words on Windows.
    // At this time, xterm may have sent Chinese through onData, and then the textarea input remains with the same combined text;
    // The submission key timestamp is retained here, so that the subsequent plain onData can be deduplicated with the same input to avoid writing again.
    return {
      eventTimeStamp: params.eventTimeStamp,
      kind: "imeCommit",
      recordedAt: params.now,
      text: null,
    };
  }

  if (params.key.length !== 1 || !isPlainTerminalInputData(params.key)) {
    return null;
  }

  return {
    eventTimeStamp: params.eventTimeStamp,
    kind: "text",
    recordedAt: params.now,
    text: params.key,
  };
}

export function markTerminalInputFallbackHandled(
  pending: readonly PendingTerminalInputFallback[],
  data: string,
): void {
  const handledText = isPlainTerminalInputData(data) ? data : getPlainTerminalInputText(data);
  if (!handledText) {
    return;
  }

  let remainingData = handledText;
  for (const item of pending) {
    if (item.handled || item.text.length === 0) {
      continue;
    }
    const index = remainingData.indexOf(item.text);
    if (index === -1) {
      continue;
    }
    item.handled = true;
    remainingData = remainingData.slice(0, index) + remainingData.slice(index + item.text.length);
  }
}

export function recordTerminalInputFallbackHandledData(params: {
  candidate: TerminalInputFallbackKeydownCandidate | null;
  data: string;
  history: readonly TerminalInputFallbackHandledData[];
  maxAgeMs: number;
  now: number;
}): {
  history: TerminalInputFallbackHandledData[];
  usedCandidate: boolean;
} {
  const retainedHistory = params.history.filter(
    (item) => params.now - item.recordedAt <= params.maxAgeMs,
  );
  const candidate = params.candidate;
  if (!candidate || params.now - candidate.recordedAt > params.maxAgeMs) {
    return {
      history: retainedHistory,
      usedCandidate: false,
    };
  }

  const data = getHandledFallbackData({ candidate, data: params.data });
  if (!data) {
    return {
      history: retainedHistory,
      usedCandidate: false,
    };
  }

  return {
    history: [
      ...retainedHistory,
      {
        consumed: false,
        data,
        keydownEventTimeStamp: candidate.eventTimeStamp,
        kind: candidate.kind,
        recordedAt: params.now,
      },
    ],
    usedCandidate: true,
  };
}

export function recordTerminalInputFallbackRecentData(params: {
  data: string;
  history: readonly TerminalInputFallbackHandledData[];
  maxAgeMs: number;
  now: number;
}): TerminalInputFallbackHandledData[] {
  // When Sogou input method submits candidate words, xterm may first write Chinese through onData and then dispatch
  // textarea composed input; this path has no stable keydown candidate and can only use recentData with a very short window to deduplicate.
  const retainedHistory = params.history.filter(
    (item) => params.now - item.recordedAt <= params.maxAgeMs,
  );
  const data = isPlainTerminalInputData(params.data)
    ? params.data
    : getPlainTerminalInputText(params.data);
  if (!data) {
    return retainedHistory;
  }

  return [
    ...retainedHistory,
    {
      consumed: false,
      data,
      keydownEventTimeStamp: params.now,
      kind: "recentData",
      recordedAt: params.now,
    },
  ];
}

export function consumeTerminalInputFallbackHandledData(params: {
  history: readonly TerminalInputFallbackHandledData[];
  inputEventTimeStamp: number;
  maxAgeMs: number;
  maxInputDelayMs: number;
  now: number;
  pending: PendingTerminalInputFallback;
}): void {
  const matched = params.history.find(
    (item) =>
      !item.consumed &&
      params.now - item.recordedAt <= params.maxAgeMs &&
      params.pending.text === item.data &&
      (item.kind === "recentData"
        ? params.now - item.recordedAt <= params.maxInputDelayMs
        : params.inputEventTimeStamp >= item.keydownEventTimeStamp &&
          params.inputEventTimeStamp - item.keydownEventTimeStamp <=
            (item.kind === "imeCommit" ? params.maxAgeMs : params.maxInputDelayMs)),
  );
  if (!matched) {
    return;
  }

  matched.consumed = true;
  params.pending.handled = true;
}

export function resolveTerminalInputFallbackAction(params: {
  pending: PendingTerminalInputFallback;
  textareaValue: string;
}): {
  shouldClearTextarea: boolean;
  shouldWrite: boolean;
} {
  const hasTextareaValue = params.textareaValue.length > 0;
  const shouldWrite = !params.pending.handled && hasTextareaValue;
  return {
    shouldClearTextarea: hasTextareaValue && (params.pending.handled || shouldWrite),
    shouldWrite,
  };
}
