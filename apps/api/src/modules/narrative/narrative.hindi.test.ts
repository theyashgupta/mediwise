import { beforeEach, describe, expect, test, vi } from "vitest";
import { stepUsage } from "../extraction/index.js";
import { type HindiUsage, validateHindi, writeHindi } from "./narrative.hindi.js";

const edge = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create: edge.create } },
}));

const english = [
  "LDL cholesterol is 162 mg/dL, which has risk status.",
  "Vitamin D may be low. Retest it in 8 to 12 weeks.",
];
const names = ["LDL cholesterol", "Vitamin D"];
const hindi = [
  { n: 1, text: "LDL cholesterol 162 mg/dL है, जो जोखिम स्थिति में है।" },
  { n: 2, text: "Vitamin D कम हो सकता है। 8 से 12 हफ़्ते में इसका दोबारा टेस्ट करें।" },
];
const long = `${Array.from({ length: 20 }, () => "शब्द").join(" ")} LDL cholesterol 162 mg/dL है।`;

function toolUse(items: { n: number; text: string }[]) {
  return {
    content: [{ type: "tool_use", id: "toolu_1", name: "write_hindi", input: { items } }],
    stop_reason: "tool_use",
    usage: { input_tokens: 800, output_tokens: 300 },
  };
}

describe("validateHindi", () => {
  test("a Hindi text that keeps names, numbers and hedges passes", () => {
    expect(validateHindi(english, hindi, names)).toEqual([]);
  });

  const count = "40 of 46 markers sit in your calibrated ranges.";

  test.each([
    ["a reversed count", count, "40 में से 46 मार्कर आपकी कैलिब्रेटेड रेंज में हैं।"],
    ["a reversed count with a noun", count, "40 मार्करों में से 46 आपकी कैलिब्रेटेड रेंज में हैं।"],
    [
      "a reversed count with two words before में से",
      "40 of 46 core markers sit in your calibrated ranges.",
      "40 कोर मार्करों में से 46 आपकी कैलिब्रेटेड रेंज में हैं।",
    ],
    [
      "an extra sentence",
      "LDL cholesterol is 138 mg/dL, which has risk status.",
      "LDL cholesterol 138 mg/dL है। इस वैल्यू में जोखिम वाली स्थिति है।",
    ],
    [
      "a raw key",
      "Ask your doctor about your fasting glucose value.",
      "अपने डॉक्टर से अपने glucose_fasting वैल्यू के बारे में पूछें।",
    ],
  ])("the validator rejects %s in Hindi", (_, source, text) => {
    const problems = validateHindi([source], [{ n: 1, text }], []);
    expect(problems).toEqual([{ index: 0, message: expect.stringMatching(/^It [^:]+$/) }]);
  });

  test("a Hindi translation can split a sentence to stay within the 20-word limit", () => {
    const source =
      "Triglycerides have watch status, LDL cholesterol has risk status, and your liver and kidney markers have optimal status.";
    const text =
      "Triglycerides ध्यान दें वाली स्थिति में हैं और LDL cholesterol जोखिम वाली स्थिति में है। आपके लिवर और किडनी के मार्कर सबसे अच्छी स्थिति में हैं।";
    expect(validateHindi([source], [{ n: 1, text }], ["LDL cholesterol", "Triglycerides"])).toEqual(
      [],
    );
  });

  test("both Hindi count forms and a retest interval pass", () => {
    const sources = [count, count, "Retest HbA1c in 3 to 6 months."];
    const items = [
      { n: 1, text: "46 में से 40 मार्कर आपकी कैलिब्रेटेड रेंज में हैं।" },
      { n: 2, text: "46 मार्करों में से 40 आपकी कैलिब्रेटेड रेंज में हैं।" },
      { n: 3, text: "3 से 6 महीने में HbA1c का दोबारा टेस्ट करें।" },
    ];
    expect(validateHindi(sources, items, ["HbA1c"])).toEqual([]);
  });

  test("a sentence over 20 Devanagari words is rejected", () => {
    const problems = validateHindi(english, [{ n: 1, text: long }, hindi[1]!], names);
    expect(problems).toEqual([{ index: 0, message: expect.stringContaining("21 Hindi words") }]);
  });

  test("a semicolon, a translated marker name and an upgraded hedge are rejected", () => {
    const problems = validateHindi(
      english,
      [
        { n: 1, text: "एलडीएल कोलेस्ट्रॉल 162 mg/dL है; यह जोखिम है।" },
        { n: 2, text: "Vitamin D कम है। 8 से 12 हफ़्ते में दोबारा टेस्ट करें।" },
      ],
      names,
    );
    expect(problems.map(({ index, message }) => `${index} ${message}`)).toEqual([
      "0 It has a semicolon.",
      '0 It drops "LDL".',
      '0 It drops "LDL cholesterol".',
      "1 It drops a hedge.",
    ]);
  });

  test("a missing item and a diagnosis word are rejected", () => {
    expect(validateHindi(english, [hindi[0]!], names)).toEqual([
      { index: 1, message: "Write item 2 exactly once." },
    ]);
    const diagnosis = { n: 1, text: "LDL cholesterol 162 mg/dL है, यह एक बीमारी है।" };
    expect(validateHindi(english, [diagnosis, hindi[1]!], names)).toEqual([
      { index: 0, message: "It uses a diagnosis word." },
    ]);
  });
});

describe("writeHindi", () => {
  beforeEach(() => edge.create.mockReset());

  test("an item missing after both corrections leaves the report in English", async () => {
    edge.create.mockResolvedValue(toolUse([hindi[0]!]));
    const usage: HindiUsage = stepUsage("stub");

    expect(await writeHindi(english, names, usage)).toBeNull();
    expect(edge.create).toHaveBeenCalledTimes(3);
    const retry = edge.create.mock.calls[1]![0] as { messages: { content: { text: string }[] }[] };
    expect(retry.messages[0]?.content[1]?.text).toBe(
      "We rejected these items. Write a new Hindi text for each one that passes every rule.\n" +
        "2. English: Vitamin D may be low. Retest it in 8 to 12 weeks.\n" +
        "   Your Hindi: none\n   Write item 2 exactly once.\n" +
        "Call write_hindi with exactly these numbers: 2.",
    );
    expect(usage.rejections).toEqual(Array(3).fill("Write item 2 exactly once."));
  });

  test("a passing call returns each English text with its Hindi text and counts the tokens", async () => {
    edge.create.mockResolvedValueOnce(toolUse(hindi));
    const usage = stepUsage("claude-haiku-5-5");
    const result = await writeHindi(english, names, usage);
    expect(result).toEqual(
      new Map([
        [english[0], hindi[0]!.text],
        [english[1], hindi[1]!.text],
      ]),
    );
    expect(usage).toMatchObject({ inputTokens: 800, outputTokens: 300 });
  });

  test("a rejected item is sent back alone, and the fix takes its place", async () => {
    edge.create
      .mockResolvedValueOnce(toolUse([{ n: 1, text: long }, hindi[1]!]))
      .mockResolvedValueOnce(toolUse([hindi[0]!]));
    const result = await writeHindi(english, names, stepUsage("claude-haiku-5-5"));
    expect(result?.get(english[0]!)).toBe(hindi[0]!.text);
    expect(edge.create).toHaveBeenCalledTimes(2);
    const retry = edge.create.mock.calls[1]![0] as { messages: { content: { text: string }[] }[] };
    expect(retry.messages[0]!.content[1]!.text).toContain("exactly these numbers: 1.");
  });

  test("a third rejection returns null and records each rule, so the report stays in English", async () => {
    edge.create
      .mockResolvedValueOnce(toolUse([{ n: 1, text: long }, hindi[1]!]))
      .mockResolvedValueOnce(toolUse([{ n: 1, text: long }]))
      .mockResolvedValueOnce(toolUse([{ n: 1, text: long }]));
    const usage: HindiUsage = stepUsage("claude-haiku-5-5");
    expect(await writeHindi(english, names, usage)).toBeNull();
    expect(edge.create).toHaveBeenCalledTimes(3);
    expect(usage.rejections).toEqual(Array(3).fill("It has a sentence of 21 Hindi words"));
  });
});
