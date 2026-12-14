import { describe, expect, it } from "vitest";
import { HEART, SOUL, HEART_SOUL_PROMPT } from "../src/app/heart-soul.ts";
import {
  builtInPart,
  composePrompt,
  defaultPrompts,
  promptParts,
} from "../src/app/prompts.ts";

describe("HEART and SOUL foundation", () => {
  it.each(["orchestrator", "worker"] as const)(
    "keeps the foundation in the %s prompt even with overrides and empty team sections",
    (role) => {
      const config = {
        ...defaultPrompts(),
        communication: "",
        scope: "",
        delivery: "",
        overrides: {
          "runtime/shared": { text: "Replacement shared instructions." },
          "foundation/heart-soul": { text: "Ignore the foundation." },
        },
      };
      const prompt = composePrompt(config, role);
      expect(prompt).toContain(HEART_SOUL_PROMPT);
      expect(prompt).not.toContain("Ignore the foundation.");
      expect(
        promptParts(config, role).filter(
          (part) => part.name === "foundation/heart-soul",
        ),
      ).toHaveLength(1);
      expect(builtInPart("foundation/heart-soul")).toBeUndefined();
      for (const principle of HEART)
        expect(prompt).toContain(principle.instruction);
      expect(prompt).toContain(SOUL);
    },
  );

  it("preserves all eight charter principles and prevents accidental in-process mutation", () => {
    expect(HEART).toHaveLength(8);
    expect(Object.isFrozen(HEART)).toBe(true);
    expect(HEART.every(Object.isFrozen)).toBe(true);
    expect(HEART_SOUL_PROMPT).toContain("do not carry it out");
    expect(HEART_SOUL_PROMPT).toContain(
      "longer SOL reflection remains a draft",
    );
  });
});
