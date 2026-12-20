/** Project the development manifest and lock into the shared runtime artifact. */
export function pluginPackageMetadata(manifest, lock) {
  if (
    lock.lockfileVersion !== 3 ||
    lock.name !== manifest.name ||
    lock.version !== manifest.version ||
    lock.packages?.[""]?.version !== manifest.version
  )
    throw new Error("Plugin packaging requires the matching v3 package lock");

  // Claude skips dependency installation when a published manifest has
  // overrides. Preserve development security overrides in the source owner,
  // and reject any future runtime override rather than silently discarding it.
  // npm marks a package `devOptional` when it is both a development dependency
  // and an optional dependency of a production package. The published shrinkwrap
  // keeps that copy, so a direct version override already recorded there does
  // not need to be repeated in the manifest.
  for (const [name, spec] of Object.entries(manifest.overrides ?? {})) {
    const matches = Object.entries(lock.packages).filter(([path]) =>
      path.endsWith(`node_modules/${name}`),
    );
    const removable = matches.every(
      ([, entry]) =>
        entry.dev === true ||
        (entry.devOptional === true &&
          typeof spec === "string" &&
          entry.version === spec),
    );
    if (matches.length === 0 || !removable)
      throw new Error(`Cannot omit a runtime or unresolved override: ${name}`);
  }

  const packageJson = { ...manifest };
  delete packageJson.devDependencies;
  delete packageJson.overrides;
  // Codex's npm source fetches the archive without installing dependencies.
  // Keep optional Frida outside the bundle so ordinary npm installs can still
  // run its host-specific installer. PTY binaries are transitive optionals of
  // a runtime dependency and are included for every supported platform by the
  // archive producer.
  packageJson.bundleDependencies = Object.keys(manifest.dependencies ?? {});
  const root = { ...lock.packages[""] };
  delete root.devDependencies;
  // npm 11 records an optional dependency in both maps. The published manifest
  // keeps it only under optionalDependencies, and the Claude install policy
  // compares those objects exactly.
  if (
    root.dependencies !== undefined &&
    root.optionalDependencies !== undefined
  )
    root.dependencies = Object.fromEntries(
      Object.entries(root.dependencies).filter(
        ([name]) => !Object.hasOwn(root.optionalDependencies, name),
      ),
    );
  const shrinkwrap = {
    ...lock,
    packages: Object.fromEntries(
      Object.entries(lock.packages).filter(([, entry]) => entry.dev !== true),
    ),
  };
  shrinkwrap.packages[""] = root;
  return { packageJson, shrinkwrap };
}
