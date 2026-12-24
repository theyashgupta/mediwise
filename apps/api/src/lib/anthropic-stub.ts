import { readFileSync } from "node:fs";
import type Anthropic from "@anthropic-ai/sdk";

type GoldenMarker = {
  rawName: string;
  markerKey: string | null;
  value: number | null;
  valueText: string | null;
  unit: string | null;
};
type Golden = { sample: string; labName: string; markers: GoldenMarker[] };
type StudyGolden = { labId: string; labName: string; ageYears: number; studies: unknown[] };

const goldens = ["sample-2024", "sample-2025"].map(
  (name) =>
    JSON.parse(
      readFileSync(new URL(`../../fixtures/golden/${name}.json`, import.meta.url), "utf8"),
    ) as Golden,
);
const studyGoldens = ["usg-pelvis-2025-03-18", "usg-pelvis-2025-03-22"].map(
  (name) =>
    JSON.parse(
      readFileSync(new URL(`../../fixtures/studies/${name}.json`, import.meta.url), "utf8"),
    ) as StudyGolden,
);
const keyByRawName = new Map(
  goldens.flatMap(({ markers }) => markers.map((m) => [m.rawName, m.markerKey] as const)),
);

function promptText(content: Anthropic.MessageParam["content"]) {
  if (typeof content === "string") return content;
  return content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
}

/** Only printed dates distinguish the two samples with matching labs and tests. */
function goldenFor(text: string) {
  const golden = goldens.find(({ sample }) => text.includes(`/${/\d{4}/.exec(sample)?.[0]}`));
  if (!golden) throw new Error("The Claude stub reads only the golden samples");
  return golden;
}

/** Fixed collection dates stabilize profile age and score. */
function collectedAt(text: string) {
  const [, day, month, year] = /Collection Date\s*:\s*(\d{2})\/(\w{3})\/(\d{4})/.exec(text) ?? [];
  if (!day || !month || !year) return undefined;
  return new Date(`${day} ${month} ${year} UTC`).toISOString().slice(0, 10);
}

/** Match by lab ID because the 2025 lab sample also mentions ultrasound. */
function studyGoldenFor(text: string) {
  return studyGoldens.find(({ labId }) => text.includes(labId));
}

/**
 * Prose tools get no call, so the read keeps the engine text.
 *
 * @remarks
 * The assistant answer cites R1, the oldest report.
 */
function toolInput(tool: string, text: string): unknown {
  switch (tool) {
    case "classify_pages": {
      const pages = Number(/This file has (\d+) pages/.exec(text)?.[1] ?? 0);
      const pageClass = studyGoldenFor(text) ? "imaging_report" : "lab_panel";
      return { pages: Array.from({ length: pages }, () => pageClass) };
    }
    case "record_studies": {
      const golden = studyGoldenFor(text);
      if (!golden) throw new Error("The Claude stub reads only the study fixtures");
      return { labName: golden.labName, ageYears: golden.ageYears, studies: golden.studies };
    }
    case "record_extraction": {
      const { labName, markers } = goldenFor(text);
      const rows = markers.map((m) => [m.rawName, m.value ?? m.valueText, m.unit, null, 1]);
      return { labName, collectedAt: collectedAt(text), panels: [{ name: null, rows }] };
    }
    case "map_markers": {
      const tests = JSON.parse(text.slice(text.indexOf("["))) as {
        index: number;
        rawName: string;
      }[];
      return {
        mappings: tests.map(({ index, rawName }) => ({
          index,
          markerKey: keyByRawName.get(rawName) ?? null,
        })),
      };
    }
    case "answer_question":
      return {
        kind: "answer",
        sentences: [{ text: "Your first report is in MediWise.", cites: ["R1"] }],
      };
    default:
      return undefined;
  }
}

export const claudeStub = {
  messages: {
    /** Golden fixtures keep e2e offline and free of API keys. */
    async create(body: Anthropic.MessageCreateParamsNonStreaming) {
      const offered = body.tools?.[0];
      const tool = offered && "name" in offered ? offered.name : "";
      const input = toolInput(tool, body.messages.map((m) => promptText(m.content)).join("\n"));
      return {
        id: "msg_stub",
        type: "message",
        role: "assistant",
        model: body.model,
        content:
          input === undefined ? [] : [{ type: "tool_use", id: "toolu_stub", name: tool, input }],
        stop_reason: input === undefined ? "end_turn" : "tool_use",
        stop_sequence: null,
        usage: {
          input_tokens: 0,
          output_tokens: 0,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
        },
      } as Anthropic.Message;
    },
  },
};
