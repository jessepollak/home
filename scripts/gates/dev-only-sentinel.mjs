import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GIT } from "./git-command.mjs";

export const DEV_ONLY_SENTINEL = ["DEV-ONLY-", "DO-NOT-COMMIT"].join("");

export function devOnlySentinelFindings(entries) {
  const findings = [];
  for (const entry of entries) {
    if (!entry.content.includes(DEV_ONLY_SENTINEL)) continue;
    const lines = entry.content.split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      if (line.includes(DEV_ONLY_SENTINEL)) {
        findings.push(`${entry.path}:${index + 1}`);
      }
    }
  }
  return findings;
}

export function repositorySentinelEntries(root) {
  const paths = execFileSync(
    GIT,
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root },
  )
    .toString()
    .split("\0")
    .filter(Boolean)
    .sort();
  const entries = [];
  for (const file of paths) {
    const full = resolve(root, file);
    let stats;
    try {
      stats = lstatSync(full);
    } catch {
      continue;
    }
    if (!stats.isFile() || stats.isSymbolicLink()) continue;
    const buffer = readFileSync(full);
    if (buffer.includes(0)) continue;
    entries.push({ path: file, content: buffer.toString("utf8") });
  }
  return entries;
}

export function runDevOnlySentinel(root = resolve(fileURLToPath(new URL("../..", import.meta.url)))) {
  const findings = devOnlySentinelFindings(repositorySentinelEntries(root));
  return findings;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const findings = runDevOnlySentinel();
  if (findings.length > 0) {
    console.error("Dev-only scaffolding marker found:");
    for (const finding of findings) console.error(`  - ${finding}`);
    process.exitCode = 1;
  }
}
