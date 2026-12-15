import {
  accessSync,
  globSync,
  constants,
  realpathSync,
  statSync,
} from "node:fs";
import { join } from "node:path";

// The caller can select an installed tool, but cannot supply a new executable.
// Directory ownership is part of the trusted build-host configuration.
const roots =
  process.platform === "win32"
    ? [
        "C:\\Program Files\\LLVM\\bin",
        "C:\\Program Files\\dotnet",
        "C:\\Program Files\\Zig",
        "C:\\Program Files\\WABT\\bin",
      ]
    : [
        "/usr/bin",
        "/usr/local/bin",
        "/opt/homebrew/bin",
        "/usr/share/dotnet",
        "/usr/local/share/dotnet",
        "/opt/zig",
        "/opt/wabt/bin",
      ];

export function systemBuildTool(request, names) {
  for (const name of names) {
    if (!/^[a-z][a-z0-9-]*$/u.test(name))
      throw new Error("Invalid build tool name");
    const filename = process.platform === "win32" ? name + ".exe" : name;
    for (const root of roots) {
      const candidate = join(root, filename);
      if (request !== name && request !== filename && request !== candidate)
        continue;
      try {
        accessSync(candidate, constants.X_OK);
        const target = realpathSync(candidate);
        if (statSync(target).isFile()) return candidate;
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
    }
  }
  throw new Error(
    `Expected a system installation of ${names.join(" or ")}. Refusing an unrecognized or unavailable executable.`,
  );
}

export function systemCompiler(request = "cc") {
  return systemBuildTool(request, ["cc", "gcc", "clang"]);
}

export function wabtExecutable(directory, name) {
  if (!["wat2wasm", "wasm-validate", "wasm-objdump", "wasm2wat"].includes(name))
    throw new Error("Unrecognized WABT program");
  const filename = process.platform === "win32" ? name + ".exe" : name;
  return systemBuildTool(join(directory, filename), [name]);
}

// Enumerate installations independently of JAVA_HOME. A version selected by
// the CI runner must match an existing installation, including its bin path.
export function jdkExecutable(name) {
  if (name !== "javac" && name !== "jar")
    throw new Error("Unsupported JDK tool");
  const home = process.env.JAVA_HOME;
  if (!home) return systemBuildTool(name, [name]);
  const patterns =
    process.platform === "win32"
      ? [
          "C:/Program Files/Java/*",
          "C:/Program Files/Eclipse Adoptium/*",
          "C:/hostedtoolcache/windows/Java_*/*/x64",
        ]
      : [
          "/usr/lib/jvm/*",
          "/opt/hostedtoolcache/Java_*/*/x64",
          "/Library/Java/JavaVirtualMachines/*/Contents/Home",
          "/opt/homebrew/Cellar/openjdk*/*/libexec/openjdk.jdk/Contents/Home",
        ];
  for (const install of globSync(patterns)) {
    if (join(install, "bin") !== join(home, "bin")) continue;
    const executable = join(
      install,
      "bin",
      process.platform === "win32" ? name + ".exe" : name,
    );
    accessSync(executable, constants.X_OK);
    if (statSync(executable).isFile()) return executable;
  }
  throw new Error("JAVA_HOME must select an installed system or runner JDK");
}
