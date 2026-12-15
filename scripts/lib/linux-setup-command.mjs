import { lstatSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

// This verifier runs as root on a clean runner. Do not accept a command
// selected by the caller, or follow an npm bin link outside the fixture.
export function linuxSetupCommand(request) {
  const prefix = new URL("../../.cache/rea-prefix/", import.meta.url);
  const command = fileURLToPath(new URL("bin/rea", prefix));
  const target = fileURLToPath(
    new URL("lib/node_modules/rea-agents/scripts/rea.mjs", prefix),
  );
  if (
    request !== command ||
    realpathSync(command) !== target ||
    !lstatSync(target).isFile()
  )
    throw new Error(
      "Expected the installed .cache/rea-prefix/bin/rea link to the packaged CLI",
    );
  return command;
}
