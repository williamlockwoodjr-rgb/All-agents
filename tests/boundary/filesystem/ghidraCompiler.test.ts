import { afterEach, expect, it, vi } from "vitest";
import { ghidraCompiler } from "../../../scripts/lib/ghidra-compiler.mjs";

afterEach(() => vi.unstubAllEnvs());

it.each([
  "",
  "./cc",
  "/tmp/cc",
  "/usr/bin/../bin/cc",
  "cc -g",
  "other",
  "C:\\Temp\\clang.exe",
])("rejects an unsupported compiler selection %j", (request) => {
  vi.stubEnv("REA_CC", request);
  expect(() => ghidraCompiler()).toThrow("REA_CC");
});

it.skipIf(process.platform === "win32")(
  "resolves the default and explicit system compiler independently of PATH",
  () => {
    vi.stubEnv("PATH", "");
    vi.stubEnv("REA_CC", undefined);
    expect(ghidraCompiler()).toBe("/usr/bin/cc");
    expect(ghidraCompiler("/usr/bin/cc")).toBe("/usr/bin/cc");
  },
);
