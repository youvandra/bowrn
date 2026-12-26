// Packs one release: the service as two files without dependencies, and the website for one network.
// npm run release -- <file with the website's VITE_ settings>
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseEnv } from "node:util";
import { build } from "rolldown";

const root = join(import.meta.dirname, "..");
const run = (command, args, options = {}) =>
  execFileSync(command, args, { cwd: root, encoding: "utf8", ...options });

const file = process.argv[2];
if (!file) throw new Error("Name the file with the website's settings.");
const settings = parseEnv(readFileSync(resolve(file), "utf8"));
/** For what the file leaves out. Without them Vite would take the values in .env.local of this computer. */
const defaults = parseEnv(readFileSync(join(root, "apps/web/.env.example"), "utf8"));
const network = settings.VITE_BOWRN_NETWORK;
if (network !== "testnet" && network !== "mainnet") throw new Error("VITE_BOWRN_NETWORK is not set.");
for (const name of ["VITE_BOWRN_API", "VITE_SITE"]) {
  if (!settings[name]?.startsWith("https://")) throw new Error(`${name} has to start with https://.`);
}
if (!settings.VITE_BOWRN_SPONSOR) throw new Error("VITE_BOWRN_SPONSOR is not set.");
// A release says which commit it is, so it has to be one.
if (run("git", ["status", "--porcelain"]).trim()) throw new Error("Commit your changes first.");
const name = `bowrn-${network}-${run("git", ["rev-parse", "--short=10", "HEAD"]).trim()}`;

const folder = join(root, "node_modules/.cache/release", name);
rmSync(folder, { recursive: true, force: true });
mkdirSync(join(folder, "api"), { recursive: true });

await build({
  input: { main: join(root, "apps/api/src/main.ts"), ctl: join(root, "apps/api/src/ctl.ts") },
  platform: "node",
  resolve: { conditionNames: ["bowrn-source", "node", "import", "default"] },
  output: {
    dir: join(folder, "api"),
    format: "esm",
    entryFileNames: "[name].js",
    chunkFileNames: "[name].js",
  },
});
writeFileSync(join(folder, "api/package.json"), '{ "type": "module" }\n');
run("npm", ["run", "build", "-w", "packages/sdk"], { stdio: "inherit" });
const web = join(folder, "web");
run("npx", ["vite", "build", "--outDir", web, "--emptyOutDir"], {
  cwd: join(root, "apps/web"),
  env: { ...process.env, ...defaults, ...settings },
  stdio: "inherit",
});
cpSync(join(root, "deploy/notice"), join(folder, "notice"), { recursive: true });
run("tar", ["-czf", `${folder}.tgz`, "-C", folder, "."], { env: { ...process.env, COPYFILE_DISABLE: "1" } });
console.log(`${join(dirname(folder), name)}.tgz`);
