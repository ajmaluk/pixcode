interface ImplUpdate {
  /** The file path changed in this round */
  changed: string[];
  /** Change description: How this version handles the counterexamples from the previous round */
  notes: string;
  /** Whether the lake build passes the self-test before delivery */
  buildOk: boolean;
}

interface Verdict {
  pass: boolean;
  /** When passing: Which file is the certificate written in? */
  proofPath?: string;
  /** When falsifying: enter a specific counterexample that can reproduce the failure */
  counterExamples?: string[];
  /** Reason for judgment, used as input for the next round of Programmer */
  reason: string;
}

const IMPL_PATH = "lean/Compress.lean";
const PROOF_PATH = "lean/CompressProof.lean";
const THEOREM = "∀ s, decompress (compress s) = s";

const programmer = agent("Programmer", {
  system:
    `You are a Lean 4 engineer. Put the implementation in ${IMPL_PATH}, and run lake build before delivery.` +
    "The deliverable is the file itself; only describe what changed in the message and do not paste the source back.",
});

const prover = agent("Prover", {
  system:
    `You are a Lean 4 formal verification expert. Read ${IMPL_PATH}, write the proof into ${PROOF_PATH}, and verify with lake build.` +
    "If it cannot be proven, set pass=false and give a concrete counterexample; do not use sorry to fake it.",
});

const MAX_ROUNDS = 10;

let impl = await programmer.ask<ImplUpdate>(
  `Implement compress / decompress in ${IMPL_PATH}, aiming to prove ${THEOREM}.`,
);
let verdict = await prover.ask<Verdict>(
  `Prove or disprove ${THEOREM}.\nImplementation: ${impl.changed.join(", ")}\n` +
    `Author notes: ${impl.notes}\nSelf-check: lake build ${impl.buildOk ? "passed" : "failed"}`,
);

let round = 1;
while (!verdict.pass && round < MAX_ROUNDS) {
  round = round + 1;
  log(`Round ${round}: ${verdict.counterExamples?.length ?? 0} counterexamples`);
  impl = await programmer.ask<ImplUpdate>(
    `The previous version failed verification.\nReason: ${verdict.reason}\n` +
      `Counterexamples: ${JSON.stringify(verdict.counterExamples ?? [])}\n` +
      `Edit ${IMPL_PATH} directly (see ${PROOF_PATH} for failed proof attempts), then run lake build to self-check.`,
  );
  verdict = await prover.ask<Verdict>(
    `The implementation has been updated (${impl.notes}). Prove or disprove ${THEOREM} again.`,
  );
}

return {
  proved: verdict.pass,
  rounds: round,
  implPath: IMPL_PATH,
  proofPath: verdict.proofPath,
  verdict,
};
