// Runs vitest with the working directory set to the folder that really owns
// node_modules. In a git worktree node_modules is a junction/symlink to the main
// checkout; started from the worktree, vitest loads two copies of itself and every
// file fails with "Vitest failed to find the runner". Starting it from the real
// location and passing --root keeps one copy. Works unchanged when node_modules is a
// normal folder.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const realModules = realpathSync(path.join(root, "node_modules"));
const cwd = path.dirname(realModules);
const bin = path.join(realModules, "vitest", "vitest.mjs");
const args = process.argv.slice(2);
const mode = args[0] === "watch" ? [] : ["run"];
if (args[0] === "watch") args.shift();

const result = spawnSync(process.execPath, [bin, ...mode, "--root", root, ...args], {
  cwd,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
