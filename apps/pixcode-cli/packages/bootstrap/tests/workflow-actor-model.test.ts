/**
 * Driver-side parsing and logging of the actor model. See dynamic-workflow/docs/execution-engine.md
 * "Subagent model (resolved model pin)".
 *
 * Starting from 2026-09-11, persona does not have a model file (docs/dynamic-workflow/authoring.md), so
 * There are only two floors left:
 *   1. `workflowActorModelPolicy` - journal pin → model slice of AgentRuntimeConfig (pure function);
 *   2. `journalActorResolvedModel` - the actual used model → dwf_actor record (read and modify, not overwrite the entire article).
 *
 * Why separate it into a file and not merge it into dynamic-workflow-run-service.test.ts: That use case is imported at runtime
 * `@pixcode/core` (real AgentRuntime), this warehouse will be stuck by `@pixcode/pixcode-cua` in the current environment. Both floors are
 * They only depend on types, so they can be run independently - and they are the only branching logic in this feature.
 */

import { describe, expect, it } from "vitest";
import type { ModelSelection } from "@pixcode/contracts";
import { InMemoryJournalStore } from "@pixcode/dynamic-workflow";
import {
  WorkflowActorModelUnboundError,
  WorkflowActorPinnedModelError,
  resolveActorPersonaModel,
  workflowActorModelPolicy,
} from "../src/app/workflow-actor-model.js";
import { workflowActorToolPolicy } from "../src/app/workflow-actor-tools.js";
import {
  journalActorResolvedModel,
  pinnedActorModel,
} from "../src/app/dynamic-workflow-run-launch.js";

function selection(providerId: string, modelId: string): ModelSelection {
  return { providerId, modelId };
}

const PARENT = selection("anthropic", "sonnet");
const OTHER = selection("anthropic", "haiku");
/** Run level selection with gear: `$level` of `subagent_model` is part of the selection and must not be dropped in the strategy. */
const RUN_CHOICE: ModelSelection = {
  providerId: "zhipu",
  modelId: "glm-5.3-flash",
  options: { reasoningLevel: "high" },
};

describe("workflowActorModelPolicy", () => {
  it("overrides nothing without a pin: the child inherits the parent session's current model", () => {
    // Empty slices mean "no coverage": the fallback is done by the baseline of the child runtime (the current model of the parent session), and there is no need for any
    // Branch - persona has no members that will change the model.
    expect(workflowActorModelPolicy({ parentSelection: PARENT }).configOverrides).toEqual({});
  });

  it("works without a parent selection at all (parent session not yet bound to a model)", () => {
    expect(workflowActorModelPolicy({}).configOverrides).toEqual({});
  });

  it("shares no config keys with the tool policy", () => {
    // create-app expands both policies into the same configOverrides object. Once the keys intersect, the one that expands later
    // Will silently eat the previous one - An actor will silently lose its tool stall or model pin.
    const model = workflowActorModelPolicy({ parentSelection: PARENT }, "anthropic/haiku");
    const overlap = Object.keys(workflowActorToolPolicy()).filter(
      (key) => key in model.configOverrides,
    );
    expect(overlap).toEqual([]);
  });
});

// ── Subagent model of this run (docs/dynamic-workflow/launch.md)─────────────────────────────
// Priority: This run's subagentModel > resume pin > parent session's current model. Omission means inheritance, explicit value means substitution:
// The pin only respects the **implicit default** ("the last model actually run" when there is no run selection), and it has nothing to say when the run selection is present.
describe("workflowActorModelPolicy (run-level subagent model)", () => {
  it("no pin + a run selection: overrides with the whole selection, reasoning level included", () => {
    // Discrimination use case: overriding by identity will silently discard `$high`, and the gear is the half spoken by the user.
    const policy = workflowActorModelPolicy({ parentSelection: PARENT, runSelection: RUN_CHOICE });
    expect(policy.configOverrides).toEqual({ modelSelection: RUN_CHOICE });
  });

  it("the run selection applies even when the parent session has no model of its own", () => {
    expect(workflowActorModelPolicy({ runSelection: RUN_CHOICE }).configOverrides).toEqual({
      modelSelection: RUN_CHOICE,
    });
  });

  it("a pin with the run selection's identity yields the run selection, not the pin", () => {
    // resume: pin remembers two segments of identity (journal only stores these two segments), and run selects the gear. When both have the same model
    // Use the **more complete** one - otherwise a resume will silently downgrade `$high` to the model's default level.
    const policy = workflowActorModelPolicy(
      { parentSelection: PARENT, runSelection: RUN_CHOICE },
      "acme/glm-5.3-flash",
    );
    expect(policy.configOverrides).toEqual({ modelSelection: RUN_CHOICE });
  });

  it("the run selection wins over a differing pin (the amend asked for the switch)", () => {
    // Regression use case (2026-09-17 testfield): The precursor’s subagent runs on the pin, and the user AmendWorkflow brings
    // If `subagent_model` is replaced with another model, the confirmation window and tool output both say "Subagents run on Z" - the result driver
    // Still press pin to create a session. Pin prevents **silent** model changes; an amend with `subagent_model` is exactly that
    // An explicit, user-visible decision that the pin has no authority to override.
    const policy = workflowActorModelPolicy(
      { parentSelection: PARENT, runSelection: RUN_CHOICE },
      "openai/gpt-x",
    );
    expect(policy.configOverrides).toEqual({ modelSelection: RUN_CHOICE });
  });

  it("a pin equal to the parent model still yields the run selection", () => {
    // The original fact of the accident: the precursor did not set subagent_model, the subagent ran on the session model (pin = parent model), amend was given
    // New options. It doesn't matter who the pin is equal to when the run option is present - it is only the default when there is no run option.
    const policy = workflowActorModelPolicy(
      { parentSelection: PARENT, runSelection: RUN_CHOICE },
      "anthropic/sonnet",
    );
    expect(policy.configOverrides).toEqual({ modelSelection: RUN_CHOICE });
  });

  it("with a run selection a malformed pin is never parsed: the run selection applies, no throw", () => {
    // The pin has nothing to do with the run selection, so we don't parse it - the loud failure of the malformed pin only belongs to "no run selection,
    // That path can only be answered by pin (see the resume pin use case below).
    const policy = workflowActorModelPolicy(
      { parentSelection: PARENT, runSelection: RUN_CHOICE },
      "haiku",
    );
    expect(policy.configOverrides).toEqual({ modelSelection: RUN_CHOICE });
  });
});

// docs/dynamic-workflow/authoring.md "Choosing a model per subagent": The model named by persona is run by
// Binding table parsing, ranked above run selections and pins.
describe("workflowActorModelPolicy (persona model)", () => {
  const ACTOR_CHOICE: ModelSelection = {
    providerId: "zhipu",
    modelId: "GLM-5.3",
    options: { reasoningLevel: "low" },
  };

  it("the persona's model wins over the run selection and a differing pin, whole", () => {
    expect(
      workflowActorModelPolicy(
        { parentSelection: PARENT, runSelection: RUN_CHOICE, actorSelection: ACTOR_CHOICE },
        "anthropic/haiku",
      ).configOverrides,
    ).toEqual({ modelSelection: ACTOR_CHOICE });
  });

  it("a malformed pin is never parsed when the persona names a model", () => {
    expect(() =>
      workflowActorModelPolicy({ actorSelection: ACTOR_CHOICE }, "no-provider-segment"),
    ).not.toThrow();
  });
});

describe("resolveActorPersonaModel", () => {
  const BINDINGS = { "GLM-5.3-Flash": "acme/GLM-5.3-Flash", "GLM-5.3$low": "acme/GLM-5.3$low" };

  it("looks the name up verbatim and returns the whole selection", () => {
    expect(resolveActorPersonaModel("GLM-5.3$low", BINDINGS)).toEqual({
      providerId: "acme",
      modelId: "GLM-5.3",
      options: { reasoningLevel: "low" },
    });
    expect(resolveActorPersonaModel("GLM-5.3-Flash", BINDINGS)).toEqual({
      providerId: "acme",
      modelId: "GLM-5.3-Flash",
    });
  });

  it("a persona without a model resolves to nothing (the run selection, pin or parent decide)", () => {
    expect(resolveActorPersonaModel(undefined, BINDINGS)).toBeUndefined();
    expect(resolveActorPersonaModel(undefined, undefined)).toBeUndefined();
  });

  it("an unbound name fails loudly, naming it and what the run did bind", () => {
    // The only way to get here is to bypass the 9010 type assertion; quietly returning the run model is to run a model that no one has approved.
    expect(() => resolveActorPersonaModel("glm-5.3-flash", BINDINGS)).toThrow(
      WorkflowActorModelUnboundError,
    );
    expect(() => resolveActorPersonaModel("x", undefined)).toThrow(/the script named no models/);
    expect(() => resolveActorPersonaModel("x", BINDINGS)).toThrow(
      /"GLM-5.3-Flash", "GLM-5.3\$low"/,
    );
  });
});

describe("workflowActorModelPolicy (resume pin)", () => {
  // pin is the persistent half of the persona freeze invariant: when there is no run option, the actor reconstructed by resume must run on
  // On the model that was actually last run, not on the model that the parent session is floating to at the moment.

  it("pin equal to the current parent model overrides nothing", () => {
    // Not overriding is a stronger expression: the child runtime's baseline is inherited along with the reasoning option; overriding by identity will
    // Options are replaced by their equivalent without options.
    const policy = workflowActorModelPolicy({ parentSelection: PARENT }, "anthropic/sonnet");
    expect(policy.configOverrides).toEqual({});
  });

  it("pin comparison ignores the parent's reasoning options (identity is provider/model)", () => {
    const policy = workflowActorModelPolicy(
      { parentSelection: { ...PARENT, options: { reasoningLevel: "high" } } },
      "anthropic/sonnet",
    );
    expect(policy.configOverrides).toEqual({});
  });

  it("pins a model that is not the current parent model (no run selection: the pin is the default)", () => {
    // Identification use case: The parent session changed the main model between two runs. Without the pin, the actor will quietly move to the new model -
    // This is exactly the silent identity change that pins are designed to prevent.
    const policy = workflowActorModelPolicy({ parentSelection: PARENT }, "openai/gpt-x");
    expect(policy.configOverrides.modelSelection).toEqual({
      providerId: "openai",
      modelId: "gpt-x",
    });
    expect(workflowActorModelPolicy({}, "anthropic/haiku").configOverrides).toEqual({
      modelSelection: OTHER,
    });
  });

  it("a malformed pin fails loudly instead of falling back to the parent model", () => {
    // The pin that is missing the provider segment is not in the native format: filling it with the parent session provider is equivalent to guessing a new identity.
    // Rather fail loudly (v1’s pin-miss strategy) than fall back silently.
    expect(() => workflowActorModelPolicy({ parentSelection: PARENT }, "haiku")).toThrow(
      WorkflowActorPinnedModelError,
    );
  });
});

describe("pinnedActorModel", () => {
  const RUN = "dwfrun-pin";
  const ACTOR = { siteId: "actor#1", ordinal: 1 };

  it("returns the journaled resolvedModel when a previous run recorded one", () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({
      runId: RUN,
      siteId: ACTOR.siteId,
      ordinal: ACTOR.ordinal,
      persona: { name: "judge" },
      resolvedModel: "anthropic/haiku",
    });
    expect(pinnedActorModel({ actor: ACTOR, journal, runId: RUN })).toBe("anthropic/haiku");
  });

  it("is undefined for a fresh actor record and for a missing record", () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    // New run: The engine has just dropped persona, and the host has not created a session yet - what the runtime factory reads at this time must be absent.
    journal.putActor({
      runId: RUN,
      siteId: ACTOR.siteId,
      ordinal: ACTOR.ordinal,
      persona: { name: "judge" },
    });
    expect(pinnedActorModel({ actor: ACTOR, journal, runId: RUN })).toBeUndefined();
    expect(
      pinnedActorModel({ actor: { siteId: "actor#9", ordinal: 1 }, journal, runId: RUN }),
    ).toBeUndefined();
  });
});

describe("journalActorResolvedModel", () => {
  const RUN = "dwfrun-1";
  const ACTOR = { siteId: "actor#1", ordinal: 1 };

  function journalWithActor() {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    // The record that the engine dropped synchronously when creatingActor: frozen persona, there is no model record yet.
    journal.putActor({
      runId: RUN,
      siteId: ACTOR.siteId,
      ordinal: ACTOR.ordinal,
      name: "judge",
      persona: { name: "judge" },
    });
    return journal;
  }

  it("records the model the runtime actually got, without touching the frozen persona", () => {
    const journal = journalWithActor();
    journalActorResolvedModel({ actor: ACTOR, journal, selection: OTHER, runId: RUN });

    expect(journal.getActor(RUN, ACTOR.siteId, ACTOR.ordinal)).toEqual({
      runId: RUN,
      siteId: ACTOR.siteId,
      ordinal: ACTOR.ordinal,
      name: "judge",
      persona: { name: "judge" },
      resolvedModel: "anthropic/haiku",
    });
  });

  it("records the parent model verbatim on the no-override path", () => {
    // "Not covering" is not a blank in the record, but the parent model itself - the cost of run is therefore auditable, and resume can see
    // Which model did I run on last time?
    const journal = journalWithActor();
    journalActorResolvedModel({ actor: ACTOR, journal, selection: PARENT, runId: RUN });

    expect(journal.getActor(RUN, ACTOR.siteId, ACTOR.ordinal)?.resolvedModel).toBe(
      "anthropic/sonnet",
    );
  });

  it("keeps a sessionId written earlier by the driver", () => {
    // putActor is the replacement of the entire record, and this record has two driver-side authors (session id and model record).
    const journal = journalWithActor();
    const existing = journal.getActor(RUN, ACTOR.siteId, ACTOR.ordinal)!;
    journal.putActor({ ...existing, sessionId: "ses_actor" });
    journalActorResolvedModel({ actor: ACTOR, journal, selection: OTHER, runId: RUN });

    expect(journal.getActor(RUN, ACTOR.siteId, ACTOR.ordinal)).toMatchObject({
      sessionId: "ses_actor",
      resolvedModel: "anthropic/haiku",
      persona: { name: "judge" },
    });
  });
});
