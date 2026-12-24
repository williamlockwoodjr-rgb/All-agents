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
  // overrides. Development-only security overrides stay in the source owner.
  // npm can mark an override target as development-only when the pinned
  // version is outside a dependent's range. An optional runtime package that
  // still depends on that name needs the pin in the published manifest, or
  // npm installs a different version. Nested or unresolved runtime overrides
  // still fail instead of being dropped.
  const dependencyNames = (entry) =>
    Object.keys({
      ...(entry.dependencies ?? {}),
      ...(entry.optionalDependencies ?? {}),
    });
  const requiredByRuntime = new Set(
    Object.entries(lock.packages).flatMap(([path, entry]) =>
      path !== "" && entry.dev === true ? [] : dependencyNames(entry),
    ),
  );
  const retainedOverrides = {};
  for (const [name, spec] of Object.entries(manifest.overrides ?? {})) {
    const matches = Object.entries(lock.packages).filter(([path]) =>
      path.endsWith(`node_modules/${name}`),
    );
    const runtime = requiredByRuntime.has(name);
    if (
      matches.length === 0 ||
      (runtime &&
        (typeof spec !== "string" ||
          matches.some(([, entry]) => entry.version !== spec))) ||
      (!runtime && matches.some(([, entry]) => entry.dev !== true))
    )
      throw new Error(`Cannot omit a runtime or unresolved override: ${name}`);
    if (runtime) retainedOverrides[name] = spec;
  }

  const packageJson = { ...manifest };
  delete packageJson.devDependencies;
  delete packageJson.overrides;
  if (Object.keys(retainedOverrides).length > 0)
    packageJson.overrides = retainedOverrides;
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
  // The override target may be marked development-only in the source lock.
  // Publish it, and the development-only packages it needs, without that flag
  // so production installation still fetches the pinned version.
  const promoted = new Set();
  const pending = [];
  for (const [name, spec] of Object.entries(retainedOverrides))
    for (const [path, entry] of Object.entries(lock.packages))
      if (path.endsWith(`node_modules/${name}`) && entry.version === spec)
        pending.push(path);
  while (pending.length > 0) {
    const path = pending.pop();
    if (promoted.has(path)) continue;
    const entry = lock.packages[path];
    if (entry?.dev !== true) continue;
    promoted.add(path);
    for (const name of dependencyNames(entry)) {
      const child = `node_modules/${name}`;
      if (lock.packages[child]?.dev === true) pending.push(child);
    }
  }
  const shrinkwrap = {
    ...lock,
    packages: Object.fromEntries(
      Object.entries(lock.packages).flatMap(([path, entry]) => {
        if (entry.dev === true && !promoted.has(path)) return [];
        if (!promoted.has(path)) return [[path, entry]];
        const published = { ...entry };
        delete published.dev;
        return [[path, published]];
      }),
    ),
  };
  shrinkwrap.packages[""] = root;
  return { packageJson, shrinkwrap };
}
