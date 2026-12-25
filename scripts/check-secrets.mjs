// Refuses secrets in git. Run by the commit hook on what is staged, or with --all on every tracked file.
import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const all = process.argv.includes("--all");
const files = git(
  ...(all ? ["ls-files", "-z"] : ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]),
)
  .split("\0")
  .filter(Boolean);

const FORBIDDEN_FILES = /(^|\/)(\.env(?!\.example$)[^/]*|[^/]+\.(pem|key|db|db-wal|db-shm))$/;
const SECRETS = [
  ["a Stellar secret key", /\bS[A-D][A-Z2-7]{54}\b/],
  ["a private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  [
    "a filled-in secret",
    /^[A-Z0-9_]*(SECRET|PRIVATE_KEY|PASSWORD|TOKEN)[A-Z0-9_]*[ \t]*=[ \t]*["']?[^\s"'#]{8,}/m,
  ],
];

const problems = [];
for (const file of files) {
  if (FORBIDDEN_FILES.test(file)) {
    problems.push(`${file}: this kind of file never goes into git`);
    continue;
  }
  // The staged version, which can differ from the one on disk.
  const text = git("show", `:${file}`);
  for (const [name, pattern] of SECRETS) {
    const found = pattern.exec(text);
    if (found) problems.push(`${file}:${text.slice(0, found.index).split("\n").length}: ${name}`);
  }
}

if (problems.length) {
  console.error(`Refused:\n${problems.map((problem) => `  ${problem}`).join("\n")}`);
  process.exit(1);
}
console.log(`No secrets in ${files.length} ${all ? "tracked" : "staged"} files.`);
