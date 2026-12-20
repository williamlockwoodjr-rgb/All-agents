import { expect, it } from "vitest";

import { pluginPackageMetadata } from "../../../scripts/lib/plugin-package.mjs";

const fixture = () => ({
  manifest: {
    name: "rea-agents",
    version: "6.8.0",
    dependencies: { runtime: "1.0.0" },
    devDependencies: { builder: "1.0.0" },
    overrides: { builder: { nested: "2.0.0" } },
  },
  lock: {
    name: "rea-agents",
    version: "6.8.0",
    lockfileVersion: 3,
    packages: {
      "": {
        name: "rea-agents",
        version: "6.8.0",
        dependencies: { runtime: "1.0.0" },
        devDependencies: { builder: "1.0.0" },
      },
      "node_modules/runtime": { version: "1.0.0", integrity: "source digest" },
      "node_modules/builder": { version: "1.0.0", dev: true },
      "node_modules/builder/node_modules/nested": {
        version: "2.0.0",
        dev: true,
      },
      "node_modules/optional": {
        version: "1.0.0",
        devOptional: true,
        optional: true,
      },
    },
  },
});

it("preserves locked runtime facts and optional dependencies without mutating source metadata", () => {
  const source = fixture();
  const before = structuredClone(source);
  const packed = pluginPackageMetadata(source.manifest, source.lock);
  expect(source).toEqual(before);
  expect(packed.packageJson).toEqual({
    name: "rea-agents",
    version: "6.8.0",
    dependencies: { runtime: "1.0.0" },
    bundleDependencies: ["runtime"],
  });
  expect(packed.shrinkwrap.packages).toEqual({
    "": {
      name: "rea-agents",
      version: "6.8.0",
      dependencies: { runtime: "1.0.0" },
    },
    "node_modules/runtime": source.lock.packages["node_modules/runtime"],
    "node_modules/optional": source.lock.packages["node_modules/optional"],
  });
});

it("keeps an optional dependency out of the published dependency map", () => {
  const { manifest, lock } = fixture();
  const dependencies = { runtime: "1.0.0", optional: "1.0.0" };
  const packed = pluginPackageMetadata(
    { ...manifest, optionalDependencies: { optional: "1.0.0" } },
    {
      ...lock,
      packages: {
        ...lock.packages,
        "": {
          ...lock.packages[""],
          dependencies,
          optionalDependencies: { optional: "1.0.0" },
        },
      },
    },
  );
  expect(packed.packageJson).toMatchObject({
    dependencies: { runtime: "1.0.0" },
    optionalDependencies: { optional: "1.0.0" },
  });
  expect(packed.shrinkwrap.packages[""]).toMatchObject({
    dependencies: { runtime: "1.0.0" },
    optionalDependencies: { optional: "1.0.0" },
  });
  expect(dependencies).toEqual({ runtime: "1.0.0", optional: "1.0.0" });
});

it("keeps a direct runtime pin that the lock already records", () => {
  const { manifest, lock } = fixture();
  const packages: Record<string, Record<string, unknown>> = lock.packages;
  packages["node_modules/runtime"] = {
    ...packages["node_modules/runtime"],
    devOptional: true,
  };
  const packed = pluginPackageMetadata(
    { ...manifest, overrides: { runtime: "1.0.0" } },
    lock,
  );
  expect(packed.packageJson.overrides).toEqual({ runtime: "1.0.0" });
});

it("publishes an override pin npm recorded as a development package", () => {
  const { manifest, lock } = fixture();
  const packages: Record<string, Record<string, unknown>> = lock.packages;
  packages["node_modules/runtime"] = {
    ...packages["node_modules/runtime"],
    optional: true,
    dependencies: { builder: "^1.0.0" },
  };
  packages["node_modules/builder"] = {
    ...packages["node_modules/builder"],
    dev: true,
    dependencies: { nested: "2.0.0" },
  };
  packages["node_modules/nested"] = {
    version: "2.0.0",
    dev: true,
  };
  const packed = pluginPackageMetadata(
    { ...manifest, overrides: { builder: "1.0.0" } },
    lock,
  );
  expect(packed.packageJson.overrides).toEqual({ builder: "1.0.0" });
  expect(packed.shrinkwrap.packages["node_modules/builder"]).toEqual({
    version: "1.0.0",
    dependencies: { nested: "2.0.0" },
  });
  expect(packed.shrinkwrap.packages["node_modules/nested"]).toEqual({
    version: "2.0.0",
  });
  expect(lock.packages["node_modules/builder"].dev).toBe(true);
});

it("refuses to discard a nested override when the package is also used at runtime", () => {
  const { manifest, lock } = fixture();
  lock.packages["node_modules/builder"].dev = false;
  expect(() => pluginPackageMetadata(manifest, lock)).toThrow(
    "runtime or unresolved override: builder",
  );
});

it("fails when an override cannot be attributed to the locked development tree", () => {
  const { manifest, lock } = fixture();
  delete (lock.packages as Record<string, unknown>)["node_modules/builder"];
  expect(() => pluginPackageMetadata(manifest, lock)).toThrow(
    "runtime or unresolved override: builder",
  );
});

it("refuses a stale lock before producing a release artifact", () => {
  const { manifest, lock } = fixture();
  lock.packages[""].version = "6.7.0";
  expect(() => pluginPackageMetadata(manifest, lock)).toThrow(
    "matching v3 package lock",
  );
});
