import assert from "node:assert/strict";
import { test } from "node:test";
import {
  realpathSync,
  mkdtempSync,
  rmSync,
  mkdirSync,
  writeFileSync,
  copyFileSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { systemCompiler, systemBuildTool } from "./system-build-tool.mjs";

test("build tools reject overrides outside the system installations", () => {
  for (const request of [
    "./cc",
    "/tmp/cc",
    "../bin/gcc",
    "cc -v",
    process.execPath,
    "",
  ]) {
    assert.throws(
      () => systemCompiler(request),
      /Expected a system installation/u,
    );
  }
  assert.throws(
    () => systemBuildTool("/tmp/strip", ["strip"]),
    /Expected a system installation/u,
  );
});
test(
  "selects the installed C compiler independently of PATH",
  { skip: process.platform === "win32" },
  () => {
    const previous = process.env.PATH;
    try {
      process.env.PATH = tmpdir();
      assert.equal(systemCompiler(), "/usr/bin/cc");
    } finally {
      if (previous === undefined) delete process.env.PATH;
      else process.env.PATH = previous;
    }
  },
);
test("verifiers use only checkout-owned fixture locations", async (t) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), "rea-selection-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const lib = join(root, "scripts/lib");
  mkdirSync(lib, { recursive: true });
  const load = async (name) => {
    const file = join(lib, name);
    copyFileSync(new URL(name, import.meta.url), file);
    return import(pathToFileURL(file).href);
  };
  const { boundaryExecutable } = await load("windows-boundary-fixture.mjs");
  const { linuxSetupCommand } = await load("linux-setup-command.mjs");
  const fixture = join(
    root,
    ".cache/windows-process-boundary/process-boundary.exe",
  );
  mkdirSync(join(root, ".cache/windows-process-boundary"), { recursive: true });
  writeFileSync(fixture, "");
  assert.equal(boundaryExecutable(fixture), fixture);
  assert.throws(() => boundaryExecutable(process.execPath));
  assert.throws(() => linuxSetupCommand(process.execPath));
  if (process.platform === "win32") return;
  rmSync(fixture);
  symlinkSync(process.execPath, fixture);
  assert.throws(() => boundaryExecutable(fixture));
  const prefix = join(root, ".cache/rea-prefix");
  const cli = join(prefix, "bin/rea");
  const installed = join(prefix, "lib/node_modules/rea-agents/scripts");
  mkdirSync(join(prefix, "bin"), { recursive: true });
  mkdirSync(installed, { recursive: true });
  writeFileSync(join(installed, "rea.mjs"), "");
  symlinkSync(join(installed, "rea.mjs"), cli);
  assert.equal(linuxSetupCommand(cli), cli);
  rmSync(cli);
  symlinkSync(process.execPath, cli);
  assert.throws(() => linuxSetupCommand(cli));
});

test("tool families reject lookalikes and untrusted JDK locations", async () => {
  const { jdkExecutable, wabtExecutable } =
    await import("./system-build-tool.mjs");
  const original = process.env.JAVA_HOME;
  try {
    process.env.JAVA_HOME = tmpdir();
    assert.throws(() => jdkExecutable("javac"), /system or runner JDK/u);
    assert.throws(() => jdkExecutable("java"), /Unsupported JDK/u);
    assert.throws(
      () => wabtExecutable(tmpdir(), "wat2wasm"),
      /system installation/u,
    );
    assert.throws(() => wabtExecutable("/usr/bin", "sh"), /Unrecognized WABT/u);
  } finally {
    if (original === undefined) delete process.env.JAVA_HOME;
    else process.env.JAVA_HOME = original;
  }
});
