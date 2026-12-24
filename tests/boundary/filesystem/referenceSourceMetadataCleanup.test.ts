import {
  type FileHandle,
  mkdir,
  open as fsOpen,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";

import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";

import { ArtifactResourceScope } from "../../../src/artifacts/ArtifactResourceScope.js";
import { importReferenceSource } from "../../../src/application/ReferenceSourceImport.js";
import { readReferenceSourceVcs } from "../../../src/application/ReferenceSourceVcsAdapter.js";
import { execFileOutput } from "../../../src/process/ExecFileOutput.js";
import { createTestTempDirectory } from "../../fixtures/temporaryDirectory.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, open: vi.fn(actual.open) };
});

const openMock = vi.mocked(fsOpen);
let actual: typeof import("node:fs/promises");

beforeEach(async () => {
  actual =
    await vi.importActual<typeof import("node:fs/promises")>(
      "node:fs/promises",
    );
  openMock.mockImplementation((...args) => actual.open(...args));
});

afterEach(() => openMock.mockReset());

const failCloseUntilAllowed = (
  target: string,
): { readonly allow: () => void; readonly calls: () => number } => {
  const closeFailure = new Error("injected metadata close failure");
  let allowClose = false;
  let closeCalls = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    if (resolve(String(args[0])) !== resolve(target)) return handle;
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      closeCalls += 1;
      if (!allowClose) throw closeFailure;
      await close();
    });
    return handle;
  });
  return {
    allow: () => {
      allowClose = true;
    },
    calls: () => closeCalls,
  };
};

const createPackedRefRepository = async () => {
  const root = await createTestTempDirectory("rea-reference-packed-owner-");
  await execFileOutput("git", ["init", "--initial-branch=main"], { cwd: root });
  await writeFile(join(root, "main.ts"), "export const value = 1;\n");
  await execFileOutput(
    "git",
    [
      "-c",
      "user.name=REA fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "--allow-empty",
      "-m",
      "fixture",
    ],
    { cwd: root },
  );
  const head = (
    await execFileOutput("git", ["rev-parse", "HEAD"], { cwd: root })
  ).stdout.trim();
  await execFileOutput("git", ["pack-refs", "--all", "--prune"], {
    cwd: root,
  });
  const looseRef = join(root, ".git", "refs", "heads", "main");
  const packedRefs = join(root, ".git", "packed-refs");
  await actual.mkdir(join(root, ".git", "refs", "heads"), {
    recursive: true,
  });
  await writeFile(looseRef, `${head}\n`);
  return { root, looseRef, packedRefs };
};

it.each([".", "nested"])(
  "retains failed %s/.gitignore cleanup under the caller's scope",
  async (directory) => {
    const root = await createTestTempDirectory("rea-reference-ignore-owner-");
    await mkdir(join(root, directory), { recursive: true });
    const path = join(root, directory, ".gitignore");
    await writeFile(path, "generated/\n");
    const resources = new ArtifactResourceScope();
    const close = failCloseUntilAllowed(path);
    onTestFinished(async () => {
      close.allow();
      await resources.close().catch(() => undefined);
    });

    const result = await importReferenceSource(
      {
        root,
        caller: "reference-source-metadata-cleanup-test",
        policy: { secretPatterns: [] },
      },
      resources,
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "io",
        cleanup: {
          resources: [path],
          reason: expect.stringContaining("injected metadata close failure"),
        },
      },
    });
    expect(close.calls()).toBe(2);

    close.allow();
    await resources.close();
    expect(close.calls()).toBe(3);
  },
);

it("retains local Git configuration cleanup before trusting ignore policy", async () => {
  const root = await createTestTempDirectory("rea-reference-config-owner-");
  await execFileOutput("git", ["init", "--initial-branch=main"], { cwd: root });
  const path = join(root, ".git", "config");
  const resources = new ArtifactResourceScope();
  const close = failCloseUntilAllowed(path);
  onTestFinished(async () => {
    close.allow();
    await resources.close().catch(() => undefined);
  });
  const result = await importReferenceSource(
    {
      root,
      caller: "reference-source-config-cleanup-test",
      policy: { secretPatterns: [] },
    },
    resources,
  );
  expect(result).toMatchObject({
    ok: false,
    error: { code: "io", cleanup: { resources: [path] } },
  });
  expect(close.calls()).toBe(2);
  close.allow();
  await resources.close();
  expect(close.calls()).toBe(3);
});

it("preserves Git metadata cleanup failure and the completed source read", async () => {
  const root = await createTestTempDirectory("rea-reference-head-owner-");
  const repository = join(root, "repository");
  const sourceRoot = join(root, "source");
  await Promise.all([mkdir(repository), mkdir(sourceRoot)]);
  await execFileOutput("git", ["init", "--initial-branch=main"], {
    cwd: repository,
  });
  const source = join(sourceRoot, "main.ts");
  const bytes = "export const value = 1;\n";
  await writeFile(source, bytes);
  await writeFile(join(sourceRoot, ".git"), "gitdir: ../repository/.git\n");
  const head = join(repository, ".git", "HEAD");
  const resources = new ArtifactResourceScope();
  const close = failCloseUntilAllowed(head);
  onTestFinished(async () => {
    close.allow();
    await resources.close().catch(() => undefined);
  });

  const result = await importReferenceSource(
    {
      root: sourceRoot,
      excludePaths: [".git"],
      caller: "reference-source-metadata-cleanup-test",
      policy: { secretPatterns: [] },
    },
    resources,
  );
  expect(result).toMatchObject({
    ok: false,
    error: {
      code: "io",
      cleanup: {
        resources: [head],
        reason: expect.stringContaining("injected metadata close failure"),
      },
      partial: {
        entries: [
          {
            kind: "file",
            path: "main.ts",
            bytes: Buffer.from(bytes),
          },
        ],
      },
    },
  });
  expect(close.calls()).toBe(2);

  close.allow();
  await resources.close();
  expect(close.calls()).toBe(3);
});

it.each([
  { read: "loose", close: "loose", code: "EIO" },
  { read: "packed", close: "packed", code: "EIO" },
  { read: "loose", close: "packed", code: "EIO" },
  { read: "packed", close: "loose", code: "EIO" },
  { read: "packed", close: "loose", code: "EISDIR" },
] as const)(
  "keeps the $read ref $code primary and retains $close ref cleanup",
  async ({ read, close, code }) => {
    const { root, looseRef, packedRefs } = await createPackedRefRepository();
    const paths = { loose: resolve(looseRef), packed: resolve(packedRefs) };
    const readFailure = Object.assign(
      new Error(`injected ${read} ref ${code}`),
      {
        code,
      },
    );

    const closeFailure = new Error(`injected ${close} ref close failure`);
    const closeCalls = new Map<FileHandle, number>();
    let readAttempted = false;
    let allowClose = false;
    const resources = new ArtifactResourceScope();
    openMock.mockImplementation(async (...args) => {
      const handle = await actual.open(...args);
      const path = resolve(String(args[0]));
      if (path === paths[read])
        vi.spyOn(handle, "read").mockImplementation(async () => {
          readAttempted = true;
          throw readFailure;
        });
      if (path === paths[close]) {
        const closeHandle = handle.close.bind(handle);
        vi.spyOn(handle, "close").mockImplementation(async () => {
          closeCalls.set(handle, (closeCalls.get(handle) ?? 0) + 1);
          if (!allowClose) throw closeFailure;
          await closeHandle();
        });
      }
      return handle;
    });
    try {
      const result = await readReferenceSourceVcs(root, resources);
      if (result.ok) throw new Error("Expected Git metadata read failure");
      expect(result.error).toMatchObject({
        code: "io",
        cleanup: {
          resources: [paths[close]],
          reason: expect.stringContaining(closeFailure.message),
        },
      });
      expect(readAttempted).toBe(true);
      expect(result.error.message).toContain(readFailure.message);
      expect(result.error.message).not.toContain(closeFailure.message);
      expect(new Set(closeCalls.values())).toEqual(new Set([2]));
    } finally {
      allowClose = true;
      await resources.close();
    }
    expect(new Set(closeCalls.values())).toEqual(new Set([3]));
  },
);

it.each(["loose", "packed"] as const)(
  "does not trust a resolved ref after a %s read fails",
  async (read) => {
    const { root, looseRef, packedRefs } = await createPackedRefRepository();
    const target = resolve(read === "loose" ? looseRef : packedRefs);
    let readAttempted = false;
    openMock.mockImplementation(async (...args) => {
      const handle = await actual.open(...args);
      if (resolve(String(args[0])) === target)
        vi.spyOn(handle, "read").mockImplementation(async () => {
          readAttempted = true;
          throw Object.assign(new Error("injected ref EIO"), { code: "EIO" });
        });
      return handle;
    });
    const resources = new ArtifactResourceScope();
    try {
      expect(await readReferenceSourceVcs(root, resources)).toEqual({
        ok: true,
        value: { kind: "unknown", head: null, dirty: null },
      });
      expect(readAttempted).toBe(true);
    } finally {
      await resources.close();
    }
  },
);

it("retains ref cleanup when cancellation occurs during close", async () => {
  const { root, packedRefs } = await createPackedRefRepository();
  const controller = new AbortController();
  const resources = new ArtifactResourceScope();
  let allowClose = false;
  let closeCalls = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    if (resolve(String(args[0])) === resolve(packedRefs)) {
      const close = handle.close.bind(handle);
      vi.spyOn(handle, "close").mockImplementation(async () => {
        closeCalls += 1;
        if (!allowClose) {
          controller.abort();
          throw new Error("injected packed ref close failure");
        }
        await close();
      });
    }
    return handle;
  });
  try {
    expect(
      await readReferenceSourceVcs(root, resources, controller.signal),
    ).toMatchObject({
      ok: false,
      error: {
        code: "cancelled",
        cleanup: { resources: [packedRefs] },
      },
    });
    expect(closeCalls).toBe(2);
  } finally {
    allowClose = true;
    await resources.close();
  }
  expect(closeCalls).toBe(3);
});
