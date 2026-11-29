import { describe, expect, it } from "vitest";
import {
  parseXmlToolCallBlock,
  stripIncompleteXmlToolCallMarkup,
  XmlToolCallFallbackFilter,
} from "../src/model/xml-tool-call-fallback.js";

describe("xml-tool-call-fallback", () => {
  it("parses Qwen/GLM <tool_call><arg_key><arg_value> Write calls cleanly", () => {
    const parsed = parseXmlToolCallBlock(
      "<tool_call>Write<arg_key>file_path</arg_key><arg_value>/tmp/viz/ai.html</arg_value><arg_key>content</arg_key><arg_value><div>Hi</div></arg_value></tool_call>",
    );
    expect(parsed).toEqual({
      name: "Write",
      input: {
        file_path: "/tmp/viz/ai.html",
        content: "<div>Hi</div>",
      },
    });
  });

  it("parses JSON-formatted <tool_call> payloads", () => {
    const parsed = parseXmlToolCallBlock(
      '<tool_call>{"name":"Read","arguments":{"file_path":"/tmp/a.txt"}}</tool_call>',
    );
    expect(parsed).toEqual({
      name: "Read",
      input: { file_path: "/tmp/a.txt" },
    });
  });

  it("streams prose, converts XML tool call into tool_call events, and promotes stop finishReason to tool-calls", () => {
    const filter = new XmlToolCallFallbackFilter();
    const events = [
      ...filter.handle({ type: "text_start", id: "t1" }),
      ...filter.handle({ type: "text_delta", id: "t1", text: "Creating view.<too" }),
      ...filter.handle({
        type: "text_delta",
        id: "t1",
        text: "l_call>Write<arg_key>file_path</arg_key><arg_value>/tmp/a.html</arg_value><arg_key>content</arg_key><arg_value><h1>AI</h1></arg_value></tool_call>",
      }),
      ...filter.handle({ type: "text_end", id: "t1" }),
      ...filter.handle({
        type: "finish",
        finishReason: "stop",
        usage: {},
      }),
    ];

    expect(
      events
        .filter((e) => e.type === "text_delta")
        .map((e) => (e.type === "text_delta" ? e.text : ""))
        .join(""),
    ).toBe("Creating view.");
    const toolCall = events.find((e) => e.type === "tool_call");
    expect(toolCall).toMatchObject({
      type: "tool_call",
      toolCall: {
        id: "call_xml_1",
        name: "Write",
        input: { file_path: "/tmp/a.html", content: "<h1>AI</h1>" },
      },
    });
    const finish = events.find((e) => e.type === "finish");
    expect(finish).toMatchObject({ finishReason: "tool-calls" });
    expect(filter.extractedToolCallCount).toBe(1);
  });

  it("preserves <tool_call> examples inside fenced markdown code blocks", () => {
    const filter = new XmlToolCallFallbackFilter();
    const events = [
      ...filter.handle({ type: "text_start", id: "t1" }),
      ...filter.handle({
        type: "text_delta",
        id: "t1",
        text: "```xml\n<tool_call>Write<arg_key>file_path</arg_key><arg_value>/a</arg_value></tool_call>\n```",
      }),
      ...filter.handle({ type: "text_end", id: "t1" }),
    ];
    expect(events.some((e) => e.type === "tool_call")).toBe(false);
  });

  it("strips truncated <tool_call><arg_key> headers without leaving broken XML markup", () => {
    const cleaned = stripIncompleteXmlToolCallMarkup(
      "<tool_call>Write<arg_key>file_path</arg_key><arg_value>/tmp/x.html</arg_value><arg_key>content</arg_key><arg_value>\n\nWhat is AI?",
    );
    expect(cleaned).toBe("What is AI?");
  });
});
