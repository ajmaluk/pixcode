import assert from "node:assert/strict";
import test from "node:test";
import { testRender } from "@mbears/opentui-react/test-utils";
import { getPixCodeCopy } from "@pixcode/i18n";
import React, { act } from "react";
import type { SidebarState } from "../src/app-model.js";
import { Sidebar } from "../src/app-sidebar.js";

test("renders localized sidebar rows without section title glyph tails", async () => {
  let view: Awaited<ReturnType<typeof testRender>> | undefined;

  await act(async () => {
    view = await testRender(
      React.createElement(
        "box",
        { style: { height: 44, width: 42 } },
        React.createElement(Sidebar, {
          ...baseSidebarState,
          copy: getPixCodeCopy("en-US").tui,
          developerMode: true,
          status: "Ready.",
        }),
      ),
      {
        height: 44,
        kittyKeyboard: true,
        otherModifiersMode: true,
        width: 42,
      },
    );
    await view.flush();
  });

  try {
    assert.ok(view);
    const lines = view
      .captureCharFrame()
      .split("\n")
      .map((line) => line.trimEnd());

    // Todos is changed to a collapsible block, and the title has the same expansion mark as the API block.
    assert.ok(lines.includes(" ▼ Todos"));
    assert.ok(lines.includes(" Progress  0/0"));
    assert.ok(lines.includes(" ▼ APIs"));
    assert.ok(lines.includes(" Model     -"));
    assert.equal(
      lines.some((line) => line.includes("Progresss")),
      false,
    );
    assert.equal(
      lines.some((line) => line.includes("ModelI")),
      false,
    );
  } finally {
    await act(async () => {
      view?.renderer.destroy();
    });
  }
});

const baseSidebarState: SidebarState = {
  busy: false,
  contextUsage: {},
  draft: "",
  lastEvent: "idle",
  messageCount: 0,
  mcpStatus: {
    loading: false,
    servers: {},
  },
  mode: "build",
  model: "glm-4.6",
  modifiedFiles: [],
  networkRequests: [],
  status: "Ready.",
  statusDetails: [],
  thoughtLevel: "medium",
  todos: [],
};
