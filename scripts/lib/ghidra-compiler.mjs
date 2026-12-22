import { accessSync, constants, statSync } from "node:fs";
import { basename } from "node:path";

// These installations and their symlinks must be controlled by the build host.
// REA_CC selects a candidate but never supplies the executable or search path.
const windows = process.platform === "win32";
const candidates = windows
  ? [String.raw`C:\Program Files\LLVM\bin\clang.exe`]
  : ["cc", "gcc", "clang"].flatMap((name) =>
      ["/usr/bin", "/usr/local/bin", "/opt/homebrew/bin"].map(
        (dir) => dir + "/" + name,
      ),
    );

export function ghidraCompiler(
  request = process.env.REA_CC ?? (windows ? "clang" : "cc"),
) {
  for (const candidate of candidates) {
    const name = basename(candidate);
    if (
      request !== candidate &&
      request !== name &&
      !(windows && request === "clang")
    )
      continue;
    try {
      if (!statSync(candidate).isFile()) continue;
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "EACCES") throw error;
    }
  }
  throw new Error(
    "REA_CC must select an installed system C compiler (cc, gcc or clang).",
  );
}
