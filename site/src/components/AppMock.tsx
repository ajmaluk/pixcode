import { useRef, useState } from "react";
import MockDropdown from "./MockDropdown";

const MODE_OPTIONS = [
  { value: "Ask before changes" },
  { value: "Edit automatically" },
  { value: "Plan only" },
];

const MODEL_OPTIONS = [
  { value: "BYOK model", sub: "Your API key · connected" },
  { value: "PixCode Models", sub: "Coming soon", disabled: true },
];

const SHORT_LABELS: Record<string, string> = {
  "Ask before changes": "Ask",
  "Edit automatically": "Auto",
  "Plan only": "Plan",
  "BYOK model": "BYOK",
};

/**
 * Interactive PixCode desktop mockup. The shell markup is auto-converted from
 * the legacy site; the two composer dropdowns, the demo input, and the
 * click-to-scroll behavior are React state.
 */
export default function AppMock() {
  const [value, setValue] = useState("");
  const [verifyOn, setVerifyOn] = useState(true);
  const [active, setActive] = useState(false);
  const [tool, setTool] = useState("preview");
  const chatRef = useRef<HTMLDivElement>(null);

  const send = () => {
    const input = value.trim();
    if (!input) return;
    const chat = chatRef.current;
    if (chat) {
      const bubble = document.createElement("div");
      bubble.className = "prompt-bubble";
      bubble.textContent = input;
      chat.appendChild(bubble);
      chat.scrollTop = chat.scrollHeight;
    }
    setValue("");
  };

  return (
    <div
      className={active ? "mock mock-active" : "mock"}
      aria-label="PixCode desktop app preview"
      onClick={() => setActive(true)}
    >
      <div className="app-shell">
        <ShellSidebar />
        <div className="app-main">
          <div className="app-top">
            <span className="title">Build a habit tracker app with streaks and reminders…</span>
            <span className="top-tag">
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
              </svg>
              pix-ai
            </span>
            <span className="top-tag branch-tag">
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M6 3v12" />
                <circle cx="18" cy="6" r="3" />
                <circle cx="6" cy="18" r="3" />
                <path d="M18 9a9 9 0 0 1-9 9" />
              </svg>
              feat/pix-ai <span className="chevron">⌵</span>
            </span>
            <span className="more-dots">···</span>
            <div className="tools">
              <button
                className={tool === "preview" ? "top-action-btn primary" : "top-action-btn"}
                type="button"
                title="Web Preview"
                aria-pressed={tool === "preview"}
                onClick={() => setTool("preview")}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
              <button
                className={tool === "layout" ? "top-action-btn primary" : "top-action-btn"}
                type="button"
                title="Layout"
                aria-pressed={tool === "layout"}
                onClick={() => setTool("layout")}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M15 3v18" />
                </svg>
              </button>
              <button
                className={tool === "split" ? "top-action-btn primary" : "top-action-btn"}
                type="button"
                title="Split"
                aria-pressed={tool === "split"}
                onClick={() => setTool("split")}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M3 12h18" />
                </svg>
              </button>
            </div>
          </div>
          <div className="app-chat" ref={chatRef}>
            <div className="prompt-bubble">
              Build a habit tracker app where I can add daily habits, keep streaks, get reminders,
              and see my weekly progress.
            </div>
            <div className="worked">Worked for 3m 1s&nbsp;&nbsp;⌄</div>
            <hr />
            <p>
              I’m going to inspect the current project structure first, then I’ll identify what
              already exists for data storage, screens, and navigation before wiring in streaks and
              reminders.
            </p>
            <div className="tool-line">
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="6" />
                <path d="M16 16l4 4" />
              </svg>{" "}
              <b>Explored</b> 1 search, 1 file <span className="fail">Failed</span>
            </div>
            <p>
              The repository looks either empty or nearly empty. I’m checking the actual directory
              contents now and confirming whether there’s an existing app to extend or whether I
              should build the app from scratch.
            </p>
            <div className="tool-line">
              <b>Ran</b> <span className="file-chip">git status --short</span>{" "}
              <span className="fail">Failed</span>
            </div>
          </div>
          <div className="app-composer">
            <input
              type="text"
              placeholder="Ask for changes"
              aria-label="Ask PixCode for a change"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") send();
              }}
            />
            <div className="composer-row">
              <span className="composer-control">
                <span className="icon" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
              </span>
              <MockDropdown
                side="mode-dd"
                options={MODE_OPTIONS}
                initial="Ask before changes"
                shortLabels={SHORT_LABELS}
              />
              <MockDropdown
                side="model-dd"
                options={MODEL_OPTIONS}
                initial="BYOK model"
                shortLabels={SHORT_LABELS}
              />
              <button
                className={
                  verifyOn
                    ? "composer-control dd-btn verify-toggle"
                    : "composer-control dd-btn verify-toggle off"
                }
                type="button"
                aria-pressed={verifyOn}
                onClick={() => setVerifyOn(!verifyOn)}
              >
                Verify
              </button>
              <span className="spacer" />
              <button
                className="app-send"
                type="button"
                aria-label="Send demo message"
                onClick={send}
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  width="15"
                  height="15"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
              </button>
            </div>
          </div>
        </div>
        <MockTodoSidebar />
      </div>
    </div>
  );
}

/* ── Left sidebar + right progress sidebar (converted from the legacy mock) ── */

function ShellSidebar() {
  const [sel, setSel] = useState(0);
  return (
    <aside className="app-side">
      <div className="app-window">
        <div className="traffic-lights">
          <span className="traffic r" />
          <span className="traffic y" />
          <span className="traffic g" />
        </div>
        <div className="window-actions">
          <svg
            className="win-icon"
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M9 3v18" />
          </svg>
          <svg
            className="win-icon"
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
          <svg
            className="win-icon muted"
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
        </div>
      </div>
      <button type="button" className="app-nav" onClick={() => setSel(0)}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span>Create a new task</span>
        <span className="kbd">⌘N</span>
      </button>
      <button type="button" className="app-nav" onClick={() => setSel(1)}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
        </svg>
        <span>Open the workspace</span>
      </button>
      <button type="button" className="app-nav" onClick={() => setSel(2)}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
        </svg>
        <span>Skill</span>
      </button>
      <div className="app-label">
        <span>Task</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M7 8h10M7 12h10M7 16h6" />
        </svg>
      </div>
      <div className="app-group-head">
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
        </svg>
        <span>habit-tracker</span>
      </div>
      {[
        { t: "Build habit streaks...", time: "2m" },
        { t: "Organize the start promp...", time: "9m" },
        { t: "Add daily reminders...", time: "14m" },
        { t: "Weekly progress chart...", time: "27m" },
        { t: "Supplementing the rule ...", time: "51m" },
      ].map((task, i) => (
        <button
          key={task.t}
          type="button"
          className={sel === i ? "app-task sel" : "app-task"}
          aria-pressed={sel === i}
          onClick={() => setSel(i)}
        >
          <span className="task-title">{task.t}</span>
          <span className="task-time">{task.time}</span>
        </button>
      ))}
      <div className="app-group-head" style={{ marginTop: "6px" }}>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
        </svg>
        <span>pixcode-website</span>
      </div>
      {[
        { t: "Fixed the bottom snappin...", time: "8m" },
        { t: "Rewrite Hero Visual's wor...", time: "3m" },
        { t: "Organize the English co...", time: "42m" },
        { t: "Adjust the layout breakpoi...", time: "1h" },
      ].map((task) => (
        <div key={task.t} className="app-task">
          <span className="task-title">{task.t}</span>
          <span className="task-time">{task.time}</span>
        </div>
      ))}
      <div className="app-user-bar">
        <div className="avatar-user">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="7" r="4" />
            <path d="M6 21v-2a6 6 0 0 1 12 0v2" />
          </svg>
        </div>
        <span className="user-name">Ajmal U K</span>
        <svg
          className="gear-icon"
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      </div>
    </aside>
  );
}

function MockTodoSidebar() {
  const goalTodos = [
    "Create the habit list, streak counter, and weekly progress view.",
    "Add daily check-in interaction and streak calculation",
    "Schedule reminders so habits are never missed",
    "Adapt the layout for mobile portrait and landscape",
    "Supplementing the rule description, reopening the entry point, and providing guidance on empty states.",
  ];
  return (
    <aside className="app-todo-sidebar" aria-label="Task progress and git tools">
      <div className="sidebar-sec">
        <div className="sec-title">Git tools</div>
        <div className="git-row changes">
          <span className="git-icon-label">
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <path d="M14 2v6h6" />
              <path d="M16 13H8" />
              <path d="M16 17H8" />
              <path d="M10 9H8" />
            </svg>
            Changes
          </span>
          <span className="git-diff">
            <span className="add">+734</span> <span className="del">-7</span>
          </span>
        </div>
        <div className="git-branch-row">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M6 3v12" />
            <circle cx="18" cy="6" r="3" />
            <circle cx="6" cy="18" r="3" />
            <path d="M18 9a9 9 0 0 1-9 9" />
          </svg>
          <span className="branch-name">feat/habit-tracker</span>
          <span className="chevron">⌵</span>
        </div>
        <div className="git-commit-row">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M3 12h6m6 0h6" />
          </svg>
          <span>Commit ···</span>
        </div>
      </div>
      <div className="sidebar-divider" />
      <div className="sidebar-sec">
        <div className="sec-header-row">
          <span className="sec-title">Goal</span>
          <span className="sec-status">Complete</span>
        </div>
        <div className="goal-card">
          <div className="goal-title-row">
            <span className="target-icon">◎</span>
            <span className="goal-title">
              Habit tracker with streaks, reminders and weekly progress...
            </span>
          </div>
          <div className="goal-meta">5/5 · 2m · 89K tokens</div>
        </div>
      </div>
      <div className="sidebar-divider" />
      <div className="sidebar-sec progress-sec">
        <div className="sec-title">Progress</div>
        <div className="todo-list">
          {goalTodos.map((t) => (
            <div key={t.slice(0, 16)} className="todo-item done">
              <span className="check-circle">✓</span>
              <span className="todo-text">{t}</span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
