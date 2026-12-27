import { readFile } from "node:fs/promises";
import ts from "typescript";

const REGISTRY = "https://registry.npmjs.org";
const CONCURRENCY = 20;

interface InstalledPackage {
  name: string;
  version: string;
  direct: boolean;
}

interface Finding extends InstalledPackage {
  reason: string;
}

async function readInstalledPackages(): Promise<InstalledPackage[]> {
  const manifest = JSON.parse(await readFile("package.json", "utf8"));
  const directNames = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {}),
  ]);

  // bun.lock has trailing commas, which JSON.parse rejects.
  const { config, error } = ts.parseConfigFileTextToJson(
    "bun.lock",
    await readFile("bun.lock", "utf8"),
  );
  if (error) throw new Error("bun.lock could not be read.");

  const packages = new Map<string, InstalledPackage>();
  for (const [key, [resolved]] of Object.entries<[string]>(config.packages)) {
    const separator = resolved.lastIndexOf("@");
    const direct = directNames.has(key);
    packages.set(resolved, {
      name: resolved.slice(0, separator),
      version: resolved.slice(separator + 1),
      direct: direct || packages.get(resolved)?.direct === true,
    });
    if (direct) directNames.delete(key);
  }

  if (directNames.size > 0) {
    throw new Error(`Not in bun.lock: ${[...directNames].join(", ")}`);
  }
  return [...packages.values()];
}

async function fetchDeprecation({ name, version }: InstalledPackage) {
  const response = await fetch(
    `${REGISTRY}/${name.replace("/", "%2F")}/${encodeURIComponent(version)}`,
    { signal: AbortSignal.timeout(30_000) },
  );
  if (!response.ok) {
    throw new Error(`npm answered ${response.status} for ${name}@${version}`);
  }
  const { deprecated } = await response.json();
  return deprecated ? String(deprecated) : null;
}

async function findDeprecated(packages: InstalledPackage[]) {
  const queue = [...packages];
  const findings: Finding[] = [];

  async function work() {
    for (let next = queue.pop(); next; next = queue.pop()) {
      const reason = await fetchDeprecation(next);
      if (reason) findings.push({ ...next, reason });
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, work));
  return findings.sort((a, b) => a.name.localeCompare(b.name));
}

const packages = await readInstalledPackages();
const findings = await findDeprecated(packages);
const direct = findings.filter((finding) => finding.direct);
const transitive = findings.filter((finding) => !finding.direct);

for (const { name, version, reason } of transitive) {
  console.warn(`warning: ${name}@${version} (transitive): ${reason}`);
}
for (const { name, version, reason } of direct) {
  console.error(`error: ${name}@${version}: ${reason}`);
}
console.log(
  `Checked ${packages.length} packages: ${direct.length} direct and ${transitive.length} transitive deprecated.`,
);
if (direct.length > 0) process.exitCode = 1;
