export type RunPhase = "idle" | "running" | "completed" | "compacting" | "goalVerifying";
export type QueueState = "empty" | "text" | "goal" | "compact" | "mixed";
export type CompactMemory = "never" | "compactable" | "justCompacted" | "notNeeded";
export type GoalState = "none" | "active" | "verifying" | "verified" | "failed";
export type TurnTarget = "latest" | "old" | "none";
export type CandidateKind = "user" | "system";
// The held status input is not queued silently.
// It is up to the user to select "clear the queue and then send/keep the queue and send immediately".
export type DecisionKind = "allow" | "reject" | "enqueue" | "choice" | "system" | "undefined";
export type NodeKind = "state" | "candidate" | "guard" | "effect" | "case" | "summary";

export interface ProductContext {
  readonly runPhase: RunPhase;
  readonly queue: QueueState;
  readonly compactMemory: CompactMemory;
  readonly canCompactAgain: boolean;
  readonly goal: GoalState;
  readonly selectedTurn: TurnTarget;
  readonly forked: boolean;
}

export interface Candidate {
  readonly id: string;
  readonly kind: CandidateKind;
  readonly label: string;
  readonly target: TurnTarget;
  readonly surface: string;
}

export interface Decision {
  readonly kind: DecisionKind;
  readonly ruleId: string;
  readonly title: string;
  readonly reason: string;
  readonly next?: ProductContext;
  readonly assertion: string;
}

export interface TraceNode {
  readonly id: string;
  readonly kind: NodeKind;
  readonly title: string;
  readonly subtitle: string;
  readonly detail: string;
  readonly context: ProductContext;
  readonly candidate?: Candidate;
  readonly decision?: Decision;
  readonly caseId?: string;
  readonly e2e?: string;
  readonly children: TraceNode[];
}

export interface TraceStats {
  readonly nodes: number;
  readonly cases: number;
  readonly rejects: number;
  readonly undefined: number;
  readonly enqueued: number;
  readonly allowed: number;
  readonly choices: number;
  readonly system: number;
}

export interface ModelProfile {
  readonly id: string;
  readonly label: string;
  readonly context: ProductContext;
}

export const profiles: ModelProfile[] = [
  {
    id: "running",
    label: "running: message is being sent",
    context: {
      runPhase: "running",
      queue: "empty",
      compactMemory: "compactable",
      canCompactAgain: true,
      goal: "active",
      selectedTurn: "latest",
      forked: false,
    },
  },
  {
    id: "completed",
    label: "completed: the message has been completed",
    context: {
      runPhase: "completed",
      queue: "empty",
      compactMemory: "compactable",
      canCompactAgain: true,
      goal: "active",
      selectedTurn: "latest",
      forked: false,
    },
  },
  {
    id: "goal-verifying",
    label: "goalVerifying: goal is being verified",
    context: {
      runPhase: "goalVerifying",
      queue: "empty",
      compactMemory: "compactable",
      canCompactAgain: true,
      goal: "verifying",
      selectedTurn: "latest",
      forked: false,
    },
  },
  {
    id: "compacting",
    label: "compacting: compacting",
    context: {
      runPhase: "compacting",
      queue: "empty",
      compactMemory: "compactable",
      canCompactAgain: true,
      goal: "active",
      selectedTurn: "latest",
      forked: false,
    },
  },
  {
    id: "just-compacted-noop",
    label: "justCompacted: just compressed, no need to continue compressing",
    context: {
      runPhase: "completed",
      queue: "empty",
      compactMemory: "justCompacted",
      canCompactAgain: false,
      goal: "active",
      selectedTurn: "latest",
      forked: false,
    },
  },
  {
    id: "just-compacted-more",
    label:
      "justCompacted: The compression has just been completed, but the compression can continue.",
    context: {
      runPhase: "completed",
      queue: "empty",
      compactMemory: "justCompacted",
      canCompactAgain: true,
      goal: "active",
      selectedTurn: "latest",
      forked: false,
    },
  },
];

export const userCandidates: Candidate[] = [
  {
    id: "sendText",
    kind: "user",
    label: "Continue sending text",
    target: "none",
    surface: "composer",
  },
  { id: "slashCompact", kind: "user", label: "Type /compact", target: "none", surface: "composer" },
  { id: "setGoal", kind: "user", label: "set goal", target: "none", surface: "goal control" },
  { id: "compact", kind: "user", label: "Click compact", target: "none", surface: "toolbar" },
  {
    id: "forkLatest",
    kind: "user",
    label: "fork latest round",
    target: "latest",
    surface: "turn actions",
  },
  { id: "forkOld", kind: "user", label: "fork old round", target: "old", surface: "turn actions" },
  {
    id: "editLatest",
    kind: "user",
    label: "Edit latest query",
    target: "latest",
    surface: "message actions",
  },
  {
    id: "editOld",
    kind: "user",
    label: "Edit old query",
    target: "old",
    surface: "message actions",
  },
];

const systemCandidates: Candidate[] = [
  {
    id: "assistantComplete",
    kind: "system",
    label: "assistant completes the current run",
    target: "none",
    surface: "runtime event",
  },
  {
    id: "compactComplete",
    kind: "system",
    label: "compact completed",
    target: "none",
    surface: "runtime event",
  },
  {
    id: "compactNoop",
    kind: "system",
    label: "compact judgment does not need to continue",
    target: "none",
    surface: "runtime event",
  },
  {
    id: "goalVerifyStart",
    kind: "system",
    label: "Start goal verification",
    target: "none",
    surface: "goal runtime",
  },
  {
    id: "goalVerifyPass",
    kind: "system",
    label: "goal verified",
    target: "none",
    surface: "goal runtime",
  },
  {
    id: "goalVerifyFail",
    kind: "system",
    label: "goal verification failed",
    target: "none",
    surface: "goal runtime",
  },
];

let nextNodeId = 0;
let nextCaseId = 0;

export function resetIds(): void {
  nextNodeId = 0;
  nextCaseId = 0;
}

export function contextLabel(context: ProductContext): string {
  return [
    `phase=${context.runPhase}`,
    `queue=${context.queue}`,
    `compact=${context.compactMemory}`,
    context.canCompactAgain ? "canCompactAgain" : "cannotCompactAgain",
    `goal=${context.goal}`,
    `turn=${context.selectedTurn}`,
    context.forked ? "forked" : "notForked",
  ].join(" / ");
}

export function contextKey(context: ProductContext): string {
  return [
    context.runPhase,
    context.queue,
    context.compactMemory,
    String(context.canCompactAgain),
    context.goal,
    context.selectedTurn,
    String(context.forked),
  ].join("|");
}

export function enumerateCandidates(context: ProductContext): Candidate[] {
  const events = systemCandidates.filter((candidate) =>
    isSystemCandidateApplicable(context, candidate),
  );
  return [...userCandidates, ...events];
}

export function buildTraceTree(context: ProductContext, maxRounds: number): TraceNode {
  resetIds();
  return buildStateNode(context, 1, maxRounds, new Map());
}

export function collectStats(root: TraceNode): TraceStats {
  const stats = {
    nodes: 0,
    cases: 0,
    rejects: 0,
    undefined: 0,
    enqueued: 0,
    allowed: 0,
    choices: 0,
    system: 0,
  };

  visit(root, (node) => {
    stats.nodes += 1;
    if (node.kind === "case") {
      stats.cases += 1;
    }
    if (node.decision?.kind === "reject") {
      stats.rejects += 1;
    }
    if (node.decision?.kind === "undefined") {
      stats.undefined += 1;
    }
    if (node.decision?.kind === "enqueue") {
      stats.enqueued += 1;
    }
    if (node.decision?.kind === "allow") {
      stats.allowed += 1;
    }
    if (node.decision?.kind === "choice") {
      stats.choices += 1;
    }
    if (node.decision?.kind === "system") {
      stats.system += 1;
    }
  });

  return stats;
}

export function flatten(root: TraceNode): TraceNode[] {
  const nodes: TraceNode[] = [];
  visit(root, (node) => nodes.push(node));
  return nodes;
}

export function decisionLabel(decision: Decision): string {
  if (decision.kind === "reject") {
    return `reject · ${decision.title}`;
  }
  if (decision.kind === "enqueue") {
    return `enqueue · ${decision.title}`;
  }
  if (decision.kind === "allow") {
    return `allow · ${decision.title}`;
  }
  if (decision.kind === "choice") {
    return `choice · ${decision.title}`;
  }
  if (decision.kind === "system") {
    return `system · ${decision.title}`;
  }
  return `undefined · ${decision.title}`;
}

function visit(node: TraceNode, fn: (node: TraceNode) => void): void {
  fn(node);
  for (const child of node.children) {
    visit(child, fn);
  }
}

function buildStateNode(
  context: ProductContext,
  round: number,
  maxRounds: number,
  seen: Map<string, number>,
): TraceNode {
  const node = makeNode({
    kind: "state",
    title: `S${round}: ${context.runPhase}`,
    subtitle: contextLabel(context),
    detail:
      "Visible product context. The next layer will do a Cartesian product enumeration of all candidate actions, and then use product guard pruning.",
    context,
    children: [],
  });

  if (round > maxRounds) {
    return makeCaseNode(
      node,
      "Reached round limit",
      "This trace has reached the current enumeration depth and requires manual review to determine whether to continue expanding.",
    );
  }

  const loopKey = `${round}:${contextKey(context)}`;
  const visited = seen.get(loopKey) ?? 0;
  if (visited > 1) {
    return makeCaseNode(
      node,
      "Repeat context",
      "The model reaches the same context again; here it should be judged whether to merge into equivalence classes.",
    );
  }
  const nextSeen = new Map(seen);
  nextSeen.set(loopKey, visited + 1);

  node.children.push(
    ...enumerateCandidates(context).map((candidate) =>
      buildCandidateNode(context, candidate, round, maxRounds, nextSeen),
    ),
  );
  return node;
}

function buildCandidateNode(
  context: ProductContext,
  candidate: Candidate,
  round: number,
  maxRounds: number,
  seen: Map<string, number>,
): TraceNode {
  const decision = evaluate(context, candidate);
  const candidateNode = makeNode({
    kind: "candidate",
    title: candidate.label,
    subtitle: `${candidate.kind} / ${candidate.surface}`,
    detail: `Candidate combination: ${contextLabel(context)} × ${candidate.label}`,
    context,
    candidate,
    children: [],
  });
  const guardNode = makeNode({
    kind: "guard",
    title: decisionLabel(decision),
    subtitle: decision.ruleId,
    detail: decision.reason,
    context,
    candidate,
    decision,
    children: [],
  });
  const effectNode = makeNode({
    kind: "effect",
    title: effectTitle(decision),
    subtitle: decision.assertion,
    detail: decision.next
      ? contextLabel(decision.next)
      : "No next state: the path is pruned here or waiting for product definition.",
    context: decision.next ?? context,
    candidate,
    decision,
    children: [],
  });

  // Choice does not expand the next state: clear/keep. Both dispositions end up in the completedCanSend path.
  if (
    decision.next &&
    decision.kind !== "reject" &&
    decision.kind !== "undefined" &&
    decision.kind !== "choice"
  ) {
    effectNode.children.push(buildStateNode(decision.next, round + 1, maxRounds, seen));
  } else {
    effectNode.children.push(
      makeCaseNode(effectNode, decision.title, decision.assertion, candidate, decision),
    );
  }

  guardNode.children.push(effectNode);
  candidateNode.children.push(guardNode);
  return candidateNode;
}

function makeCaseNode(
  base: TraceNode,
  title: string,
  detail: string,
  candidate?: Candidate,
  decision?: Decision,
): TraceNode {
  nextCaseId += 1;
  const caseId = `CASE-${String(nextCaseId).padStart(5, "0")}`;
  return makeNode({
    kind: "case",
    title: caseId,
    subtitle: title,
    detail,
    context: base.context,
    candidate,
    decision,
    caseId,
    e2e: buildE2eAssertion(base.context, candidate, decision),
    children: [],
  });
}

function makeNode(input: Omit<TraceNode, "id">): TraceNode {
  nextNodeId += 1;
  return {
    ...input,
    id: `n-${nextNodeId}`,
  };
}

function effectTitle(decision: Decision): string {
  if (decision.kind === "reject") {
    return "Pruning: Show explicit rejection";
  }
  if (decision.kind === "enqueue") {
    return "Side effect: Enter the message queue";
  }
  if (decision.kind === "allow") {
    return "Side effects: action takes effect";
  }
  if (decision.kind === "system") {
    return "System Events: Advancement Phase";
  }
  if (decision.kind === "choice") {
    return "Blocking: waiting for user decision queue disposition";
  }
  return "Undefined: Product review required";
}

// Export as an executable ruling table (02-projection "Rule module sinking"):
// The guard derivation of the CLI projection must be consistent with this function one by one, as determined by the bootstrap
// formal-proof-consistency Gold Test Mechanical Endorsement.
export function evaluate(context: ProductContext, candidate: Candidate): Decision {
  if (candidate.kind === "system") {
    return evaluateSystem(context, candidate);
  }

  if (context.runPhase === "running") {
    return evaluateRunning(context, candidate);
  }
  if (context.runPhase === "compacting") {
    return evaluateCompacting(context, candidate);
  }
  if (context.runPhase === "goalVerifying") {
    return evaluateGoalVerifying(context, candidate);
  }
  if (context.runPhase === "completed") {
    return evaluateCompleted(context, candidate);
  }
  return evaluateIdle(context, candidate);
}

function evaluateRunning(context: ProductContext, candidate: Candidate): Decision {
  if (candidate.id === "sendText") {
    return enqueue(
      context,
      candidate,
      "queueTextWhileRunning",
      "Continue to send text into the message queue while running.",
    );
  }
  if (candidate.id === "setGoal") {
    return enqueue(
      context,
      candidate,
      "queueGoalWhileRunning",
      "Set goal to enter the message queue when running.",
    );
  }
  if (candidate.id === "slashCompact" || candidate.id === "compact") {
    return enqueue(
      context,
      candidate,
      "runningCompactQueues",
      "When running compact enters the FIFO as a maintenance intent.",
    );
  }
  if (candidate.id === "forkLatest" || candidate.id === "forkOld") {
    return reject(
      context,
      "runningCannotFork",
      "Cannot fork while running",
      "Neither the latest round nor the old round can be forked.",
    );
  }
  if (candidate.id === "editLatest" || candidate.id === "editOld") {
    return reject(
      context,
      "runningCannotEditQuery",
      "Query cannot be edited while running",
      "During the sending process, neither the latest query nor the historical query can be edited.",
    );
  }
  return undefinedDecision(context, candidate, "runningUnhandled");
}

function evaluateCompacting(context: ProductContext, candidate: Candidate): Decision {
  if (candidate.id === "compact" || candidate.id === "slashCompact") {
    return reject(
      context,
      "compactingCannotCompact",
      "Compacting in progress, cannot compact again",
      "Entries must be deduplicated or disabled.",
    );
  }
  // Re-ruling (compactingAcceptsFutureInput):
  // compact is a maintenance step, user input is future intention → enqueuing, compact is not interrupted.
  if (candidate.id === "sendText" || candidate.id === "setGoal") {
    return enqueue(
      context,
      candidate,
      "compactingAcceptsFutureInput",
      "When compacting, enter an append queue without interrupting compaction.",
    );
  }
  if (candidate.id === "forkLatest" || candidate.id === "forkOld") {
    return reject(
      context,
      "compactingCannotFork",
      "Compacting, cannot fork",
      "Avoid forking into semi-compressed contexts.",
    );
  }
  return undefinedDecision(context, candidate, "compactingUnhandled");
}

function evaluateGoalVerifying(context: ProductContext, candidate: Candidate): Decision {
  if (candidate.id === "compact" || candidate.id === "slashCompact") {
    return enqueue(
      context,
      candidate,
      "goalVerifierAcceptsFutureInput",
      "Compact adds queue in goal verifier without interrupting verification.",
    );
  }
  if (candidate.id === "sendText" || candidate.id === "setGoal") {
    return enqueue(
      context,
      candidate,
      "goalVerifierAcceptsFutureInput",
      "Enter additional queue in goal verifier without interrupting verification.",
    );
  }
  if (candidate.id === "forkLatest" || candidate.id === "forkOld") {
    return reject(
      context,
      "goalVerifyingCannotFork",
      "goal cannot be forked during verification",
      "Forking during the verification phase will destroy the attribution of results.",
    );
  }
  return undefinedDecision(context, candidate, "goalVerifyingUnhandled");
}

function evaluateCompleted(context: ProductContext, candidate: Candidate): Decision {
  if (candidate.id === "forkLatest" || candidate.id === "forkOld") {
    return allow(context, "completedCanFork", "You can fork after completion", {
      ...context,
      forked: true,
      selectedTurn: candidate.target,
    });
  }
  if (candidate.id === "compact" || candidate.id === "slashCompact") {
    if (context.queue !== "empty") {
      return enqueue(
        context,
        candidate,
        "heldCompactQueues",
        "Compact appends to the end of the queue under held queue without bypassing future intentions.",
      );
    }
    if (context.compactMemory === "justCompacted" && !context.canCompactAgain) {
      return reject(
        context,
        "justCompactedNoNeed",
        "Just finished compressing, no need to compress",
        "compact can be clicked, but the model returns a noop prompt.",
      );
    }
    return allow(context, "completedCanCompact", "After completion, you can compact", {
      ...context,
      runPhase: "compacting",
      compactMemory: "compactable",
    });
  }
  // held judgment: The queue that is still stuck under completed can only be the held queue with autoDrain=false
  // (When autoDrain=true, assistantComplete is consumed, and completed+queue>0 does not persist).
  // Re-judgment (heldQueueInputRequiresChoice, replacing the original heldQueueCapturesNewInput):
  // Input under held is not silently queued, and is sent after the user selects clear/keep queue.
  if (candidate.id === "sendText") {
    if (context.queue !== "empty") {
      return choice(
        context,
        "heldQueueInputRequiresChoice",
        "Sending under held queue requires user decision",
        'It displays "clear the queue and send it/retain the queue and send it immediately", and the disposition goes up with the command.',
      );
    }
    return allow(context, "completedCanSend", "Continue sending after completion", {
      ...context,
      runPhase: "running",
      queue: "empty",
    });
  }
  if (candidate.id === "setGoal") {
    if (context.queue !== "empty") {
      return choice(
        context,
        "heldQueueInputRequiresChoice",
        "Setting goal under held queue requires user decision",
        "Same as sendText: composer input is unified and choice is used.",
      );
    }
    return allow(context, "completedCanSetGoal", "After completion, you can set the goal", {
      ...context,
      goal: "active",
    });
  }
  return undefinedDecision(context, candidate, "completedUnhandled");
}

function evaluateIdle(context: ProductContext, candidate: Candidate): Decision {
  if (candidate.id === "sendText") {
    return allow(context, "idleCanSend", "Send message when idle", {
      ...context,
      runPhase: "running",
      queue: "empty",
    });
  }
  if (candidate.id === "setGoal") {
    return allow(context, "idleCanSetGoal", "Set goal when idle", {
      ...context,
      goal: "active",
    });
  }
  if (candidate.id === "compact" || candidate.id === "slashCompact") {
    return reject(
      context,
      "idleCannotCompact",
      "no compressible context",
      "compact should be disabled or prompted when there is no completion message.",
    );
  }
  if (candidate.id === "forkLatest" || candidate.id === "forkOld") {
    return reject(
      context,
      "idleCannotFork",
      "There are no rounds to fork",
      "Fork should be disabled when a round has not been completed.",
    );
  }
  if (candidate.id === "editLatest" || candidate.id === "editOld") {
    return reject(
      context,
      "idleCannotEdit",
      "There is no editable query",
      "The edit entry should not appear without query.",
    );
  }
  return undefinedDecision(context, candidate, "idleUnhandled");
}

function evaluateSystem(context: ProductContext, candidate: Candidate): Decision {
  if (candidate.id === "assistantComplete") {
    return systemTransition(
      context,
      "assistantComplete",
      "assistant completed",
      drainQueueAfterRun(context),
    );
  }
  if (candidate.id === "compactComplete") {
    return systemTransition(context, "compactComplete", "compact completed", {
      ...context,
      runPhase: "completed",
      compactMemory: "justCompacted",
      canCompactAgain: true,
    });
  }
  if (candidate.id === "compactNoop") {
    return systemTransition(context, "compactNoop", "compact Judgment no need to continue", {
      ...context,
      runPhase: "completed",
      compactMemory: "justCompacted",
      canCompactAgain: false,
    });
  }
  if (candidate.id === "goalVerifyStart") {
    return systemTransition(context, "goalVerifyStart", "Enter goal verification", {
      ...context,
      runPhase: "goalVerifying",
      goal: "verifying",
    });
  }
  if (candidate.id === "goalVerifyPass") {
    return systemTransition(context, "goalVerifyPass", "goal verified", {
      ...context,
      runPhase: "completed",
      goal: "verified",
    });
  }
  return systemTransition(context, "goalVerifyFail", "goal verification failed", {
    ...context,
    runPhase: "completed",
    goal: "failed",
  });
}

function isSystemCandidateApplicable(context: ProductContext, candidate: Candidate): boolean {
  if (candidate.id === "assistantComplete") {
    return context.runPhase === "running";
  }
  if (candidate.id === "compactComplete" || candidate.id === "compactNoop") {
    return context.runPhase === "compacting";
  }
  if (candidate.id === "goalVerifyStart") {
    return context.runPhase === "completed" && context.goal === "active";
  }
  if (candidate.id === "goalVerifyPass" || candidate.id === "goalVerifyFail") {
    return context.runPhase === "goalVerifying";
  }
  return false;
}

function allow(
  context: ProductContext,
  ruleId: string,
  title: string,
  next: ProductContext,
): Decision {
  return {
    kind: "allow",
    ruleId,
    title,
    reason: title,
    next,
    assertion:
      "The action should take effect and the UI, message ownership, and button state should be consistent with the next context.",
  };
}

function enqueue(
  context: ProductContext,
  candidate: Candidate,
  ruleId: string,
  reason: string,
): Decision {
  const queued =
    candidate.id === "setGoal"
      ? "goal"
      : candidate.id === "compact" || candidate.id === "slashCompact"
        ? "compact"
        : "text";
  return {
    kind: "enqueue",
    ruleId,
    title:
      queued === "goal"
        ? "goal join the team"
        : queued === "compact"
          ? "compact enqueue"
          : "Text message queued",
    reason,
    next: {
      ...context,
      queue: mergeQueue(context.queue, queued),
    },
    assertion:
      queued === "goal"
        ? "The goal intent must be retained in the queue."
        : queued === "compact"
          ? "The compact maintenance intent must be retained in the queue, and user rows cannot be generated."
          : "User text messages must be retained in the queue.",
  };
}

function choice(context: ProductContext, ruleId: string, title: string, reason: string): Decision {
  return {
    kind: "choice",
    ruleId,
    title,
    reason,
    // None next: The status will not be advanced until the user submits the disposition (clear/keep will end at startNow).
    next: context,
    assertion:
      "A clear choice must be presented, and no entry into the queue or delivery is allowed before the user's decision.",
  };
}

function reject(context: ProductContext, ruleId: string, title: string, reason: string): Decision {
  return {
    kind: "reject",
    ruleId,
    title,
    reason,
    assertion: "This path must show clear feedback and must not have prohibited side effects.",
    next: context,
  };
}

function systemTransition(
  context: ProductContext,
  ruleId: string,
  title: string,
  next: ProductContext,
): Decision {
  return {
    kind: "system",
    ruleId,
    title,
    reason: "System asynchronous events advance product status.",
    next,
    assertion:
      "System events must be assigned to the current session/run and cannot pollute other traces.",
  };
}

function undefinedDecision(
  context: ProductContext,
  candidate: Candidate,
  ruleId: string,
): Decision {
  return {
    kind: "undefined",
    ruleId,
    title: "Product expectation is undefined",
    reason: `The model doesn't yet know whether ${context.runPhase} + ${candidate.label} should allow, reject, or enqueue.`,
    assertion:
      "Manual review is required: supplement product rules, prune to invalid, or mark as ignored.",
  };
}

function mergeQueue(queue: QueueState, item: "text" | "goal" | "compact"): QueueState {
  if (queue === "empty") {
    return item;
  }
  if (queue === item) {
    return queue;
  }
  return "mixed";
}

function drainQueueAfterRun(context: ProductContext): ProductContext {
  if (context.queue === "text") {
    return { ...context, runPhase: "running", queue: "empty" };
  }
  if (context.queue === "goal") {
    return { ...context, runPhase: "completed", queue: "empty", goal: "active" };
  }
  if (context.queue === "compact") {
    return { ...context, runPhase: "compacting", queue: "empty" };
  }
  if (context.queue === "mixed") {
    return { ...context, runPhase: "running", queue: "goal" };
  }
  return {
    ...context,
    runPhase: "completed",
    compactMemory: context.compactMemory === "never" ? "compactable" : context.compactMemory,
  };
}

function buildE2eAssertion(
  context: ProductContext,
  candidate?: Candidate,
  decision?: Decision,
): string {
  if (!candidate || !decision) {
    return "Record the current trace and determine whether expansion needs to continue.";
  }
  if (decision.kind === "reject") {
    return `Given ${contextLabel(context)}, when ${candidate.label}, then show "${decision.title}" and no forbidden side effect occurs.`;
  }
  if (decision.kind === "enqueue") {
    return `Given ${contextLabel(context)}, when ${candidate.label}, then queue state becomes ${decision.next?.queue ?? "unknown"}.`;
  }
  if (decision.kind === "allow") {
    return `Given ${contextLabel(context)}, when ${candidate.label}, then transition to ${decision.next ? contextLabel(decision.next) : "next context"}.`;
  }
  if (decision.kind === "system") {
    return `Given ${contextLabel(context)}, when system emits ${candidate.label}, then reconcile to ${decision.next ? contextLabel(decision.next) : "next context"}.`;
  }
  return `Given ${contextLabel(context)}, when ${candidate.label}, product expectation is undefined and must be reviewed.`;
}
