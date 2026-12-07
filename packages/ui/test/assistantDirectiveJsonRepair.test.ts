import { describe, expect, it } from "vitest";
import { repairAssistantDirectiveJson } from "@/lib/assistantDirectiveParser.js";
import { projectGenUiReferences } from "@/gen-ui/domain/references.js";

// Real shape emitted by a weaker model: the first question's `options` array is missing its
// closing `]`, so `"answers"` appears while the array is still open.
const MALFORMED_QUIZ =
  '::quiz{"kind":"quiz","title":"AI Knowledge Quiz","questions":[{"prompt":"What does ML stand for?","type":"single","options":[{"id":"A","text":"Machine Learning"},{"id":"B","text":"Model Logic"},{"id":"C","text":"Memory Layout"},{"id":"D","text":"Multi-layer"},"answers":["A"],"explanation":"Machine Learning."},{"prompt":"Which is a type of machine learning?","type":"multiple","options":[{"id":"A","text":"Supervised"},{"id":"B","text":"Unsupervised"},{"id":"C","text":"Reinforcement"},{"id":"D","text":"Compilation"}],"answers":["A","B","C"],"explanation":"All three are learning types."}]}';

describe("repairAssistantDirectiveJson", () => {
  it("inserts the missing array closer before the parent key", () => {
    const repaired = JSON.parse(
      repairAssistantDirectiveJson(MALFORMED_QUIZ.slice("::quiz".length)),
    );
    expect(repaired.questions).toHaveLength(2);
    expect(repaired.questions[0].options).toHaveLength(4);
    expect(repaired.questions[0].answers).toEqual(["A"]);
    expect(repaired.questions[1].answers).toEqual(["A", "B", "C"]);
  });

  it("leaves valid JSON byte-for-byte unchanged", () => {
    const valid = `{
  "kind": "quiz",
  "title": "Deep Learning — Practice Test",
  "questions": [
    {
      "prompt": "Which are specified in model.compile()?",
      "type": "multiple",
      "options": [
        { "id": "A", "text": "Optimizer" },
        { "id": "B", "text": "Loss function" }
      ],
      "answers": ["A", "B"],
      "explanation": "Compile configures optimizer and loss."
    }
  ],
  "nested": { "ok": true, "count": 3, "ratio": -1.5e2, "empty": [], "none": null }
}`;
    expect(repairAssistantDirectiveJson(valid)).toBe(valid);
  });

  it("does not invent content for a truncated payload", () => {
    const truncated = '{"kind":"quiz","questions":[{"prompt":"unterminated"';
    expect(() => JSON.parse(repairAssistantDirectiveJson(truncated))).toThrow();
  });

  it("inserts missing commas and colons and drops trailing commas", () => {
    const cases = [
      '{"a":1 "b":2}',
      '{"a":1,,"b":2}',
      '{"a":1,}',
      '["a" "b"]',
      '[{"a":1}{"b":2}]',
      '{"a" 1}',
      "[,1]",
      "[1,]",
    ];
    for (const malformed of cases) {
      expect(() => JSON.parse(malformed)).toThrow();
      expect(() => JSON.parse(repairAssistantDirectiveJson(malformed))).not.toThrow();
    }
    expect(JSON.parse(repairAssistantDirectiveJson('{"a":1 "b":2}'))).toEqual({ a: 1, b: 2 });
    expect(JSON.parse(repairAssistantDirectiveJson('[{"a":1}{"b":2}]'))).toEqual([
      { a: 1 },
      { b: 2 },
    ]);
  });

  it("keeps escaped quotes and colons inside strings intact", () => {
    const valid =
      '{"kind":"quiz","title":"A: \\"B\\"","questions":[{"prompt":"Ratio 1:2","type":"single","options":[{"id":"A","text":"a:b"},{"id":"B","text":"c\\"d"}],"answers":["A"]}]}';
    expect(repairAssistantDirectiveJson(valid)).toBe(valid);
    const malformed = '{"title":"a:b" "kind":"quiz"}';
    expect(JSON.parse(repairAssistantDirectiveJson(malformed))).toEqual({
      title: "a:b",
      kind: "quiz",
    });
  });

  it("closes a container closed by the wrong token", () => {
    expect(JSON.parse(repairAssistantDirectiveJson('{"a":[1}'))).toEqual({ a: [1] });
  });

  it("projects the repaired directive as a native quiz instead of an invalid reference", () => {
    const parts = projectGenUiReferences(MALFORMED_QUIZ, true);
    const quizParts = parts.filter((part) => part.kind === "quiz");
    expect(quizParts).toHaveLength(1);
    expect(parts.some((part) => part.kind === "invalid")).toBe(false);
    if (quizParts[0]?.kind === "quiz") {
      expect(quizParts[0].quiz.questions).toHaveLength(2);
    }
  });

  it("restores the missing text key in a quiz option", () => {
    const malformed =
      '::quiz{"kind":"quiz","questions":[{"prompt":"What is overfitting?","type":"single","options":[{"id":"A","text":"Good on training, bad on new data"},{"id":"B":"A model that is too simple"},{"id":"C","text":"Slow training"},{"id":"D","text":"Too little data"}],"answers":["A"],"explanation":"It memorizes training data."}]}';
    const parts = projectGenUiReferences(malformed, true);
    const quizParts = parts.filter((part) => part.kind === "quiz");
    expect(quizParts).toHaveLength(1);
    if (quizParts[0]?.kind === "quiz") {
      expect(quizParts[0].quiz.questions[0]?.options[1]).toEqual({
        id: "B",
        text: "A model that is too simple",
      });
    }
  });

  it("repairs the same missing closer in a flashcard deck", () => {
    const malformedDeck =
      '::flashcards{"kind":"flashcards","cards":[{"front":"Q1","back":"A1"},{"front":"Q2","back":"A2"},"title":"Deck"}';
    const repaired = JSON.parse(
      repairAssistantDirectiveJson(malformedDeck.slice("::flashcards".length)),
    );
    expect(repaired.cards).toHaveLength(2);
    expect(repaired.title).toBe("Deck");
  });
});
