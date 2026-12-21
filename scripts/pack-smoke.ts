import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { z } from "zod";

const manifestSchema = z.object({
  name: z.string(),
  exports: z.object({ ".": z.object({ types: z.string(), default: z.string() }) }),
});

function run(command: string, args: readonly string[], cwd: string): string {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    throw new Error(
      `Expected \`${command} ${args.join(" ")}\` in ${cwd} to exit 0, got ${String(result.status)}:\n${result.stdout}${result.stderr}`,
    );
  }
  return result.stdout;
}

const root = process.cwd();
const work = mkdtempSync(join(tmpdir(), "pack-smoke-"));

try {
  run("pnpm", ["run", "--silent", "build"], root);
  run("pnpm", ["pack", "--pack-destination", work], root);
  const tarball = readdirSync(work).find((file) => file.endsWith(".tgz"));
  if (tarball === undefined) throw new Error(`Expected pnpm pack to write a .tgz into ${work}`);

  const manifest = manifestSchema.parse(
    JSON.parse(run("tar", ["-xOzf", join(work, tarball), "package/package.json"], work)),
  );
  const packed = run("tar", ["-tzf", join(work, tarball)], work).split("\n");
  for (const file of [manifest.exports["."].types, manifest.exports["."].default]) {
    const entry = `package/${file.replace(/^\.\//u, "")}`;
    if (!packed.includes(entry))
      throw new Error(`Expected the tarball to hold ${entry}, its exports name it`);
  }
  const leaked = packed.filter((file) => /\.test\.|\/tests\//u.test(file));
  if (leaked.length > 0)
    throw new Error(`Expected no test files in the tarball, found ${leaked.join(", ")}`);

  const consumer = join(work, "consumer");
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({ name: "consumer", private: true, type: "module" }),
  );
  run("pnpm", ["add", "--prefer-offline", resolve(work, tarball)], consumer);
  run(
    process.execPath,
    ["--input-type=module", "-e", `await import(${JSON.stringify(manifest.name)});`],
    consumer,
  );
  process.stdout.write(`pack smoke: ${tarball} installs and imports\n`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
