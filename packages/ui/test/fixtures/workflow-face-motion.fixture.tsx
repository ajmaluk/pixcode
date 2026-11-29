import { createRoot } from "react-dom/client";
import { useState } from "react";
import { WorkflowAgentFace } from "@/components/workflow-timeline/WorkflowAgentFace.js";
import type { StepRunStatus } from "@/components/workflow-graph/types.js";

function Preview() {
  const [status, setStatus] = useState<StepRunStatus>("running");
  return (
    <main>
      <h1>Workflow avatar · natural random gaze</h1>
      <p>
        Switch status to observe the gaze; each face is independently random. The bottom row is the
        minimum 20px size.
      </p>
      <nav>
        {(["running", "pending", "failed", "done"] as const).map((value, i) => (
          <button
            key={value}
            onClick={() => setStatus(value)}
            aria-pressed={status === value}
            data-status={value}
          >
            {["Running", "Waiting", "Failed", "Done"][i]}
          </button>
        ))}
      </nav>
      {[48, 20].map((size) => (
        <section key={size} style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 28 }}>
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} style={{ width: size, height: size, display: "inline-block" }}>
              <WorkflowAgentFace avatarIndex={i} name={`Agent ${i + 1}`} status={status} />
            </span>
          ))}
        </section>
      ))}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Preview />);
