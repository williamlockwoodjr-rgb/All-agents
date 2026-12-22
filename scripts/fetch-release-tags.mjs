#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function main() {
  const packageJson = JSON.parse(await readFile("package.json", "utf8"));
  const repositoryUrl =
    typeof packageJson.repository === "string"
      ? packageJson.repository
      : packageJson.repository?.url;
  if (typeof repositoryUrl !== "string") {
    throw new Error("package.json must declare its canonical repository URL.");
  }

  const url = new URL(repositoryUrl.replace(/^git\+/u, ""));
  const repositoryPath = url.pathname.replace(/\.git$/u, "");
  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.username !== "" ||
    url.password !== "" ||
    !/^\/[\w.-]+\/[\w.-]+$/u.test(repositoryPath)
  ) {
    throw new Error(
      `Unsupported canonical repository URL: ${repositoryUrl}`,
    );
  }

  const remote = `https://github.com${repositoryPath}.git`;
  await execFileAsync(
    "git",
    [
      "fetch",
      "--no-tags",
      remote,
      "refs/tags/rea-agents-*:refs/tags/rea-agents-*",
    ],
    { encoding: "utf8" },
  );
  process.stdout.write(`Fetched published release tags from ${remote}.\n`);
}

await main().catch((error) => {
  process.stderr.write(
    `Could not fetch published release tags: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
