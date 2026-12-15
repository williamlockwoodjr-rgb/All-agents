import { lstatSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Both Windows workflows download the fixture to this checkout-relative path.
// The argument selects whether to run the checks, never an arbitrary program.
const expected = fileURLToPath(
  new URL(
    "../../.cache/windows-process-boundary/process-boundary.exe",
    import.meta.url,
  ),
);

export function boundaryExecutable(requested) {
  if (resolve(requested) !== expected)
    throw new Error("Expected the checkout's process-boundary.exe fixture");
  if (
    !lstatSync(expected).isFile() ||
    realpathSync.native(expected) !== expected
  )
    throw new Error(
      "Expected a regular process boundary fixture without links",
    );
  return expected;
}
