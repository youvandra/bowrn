import { chmod, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StrKey } from "@stellar/stellar-sdk";
import { expect, onTestFinished, test } from "vitest";
import { fileSigner } from "../src/node.ts";

async function keyPath() {
  const folder = await mkdtemp(join(tmpdir(), "bowrn-"));
  onTestFinished(() => rm(folder, { recursive: true }));
  return join(folder, "key");
}

test("creates a key only its owner can read, and keeps using it", async () => {
  const path = await keyPath();
  const first = await fileSigner(path);
  expect((await stat(path)).mode & 0o777).toBe(0o600);
  expect(StrKey.isValidEd25519SecretSeed((await readFile(path, "utf8")).trim())).toBe(true);
  expect((await fileSigner(path)).address).toBe(first.address);
});

test("refuses a key other users can read", async () => {
  const path = await keyPath();
  await fileSigner(path);
  await chmod(path, 0o644);
  await expect(fileSigner(path)).rejects.toMatchObject({ code: "bad_key_file" });
});

test("refuses a file without a key and leaves it as it was", async () => {
  const path = await keyPath();
  await writeFile(path, "something else", { mode: 0o600 });
  await expect(fileSigner(path)).rejects.toMatchObject({ code: "bad_key_file" });
  expect(await readFile(path, "utf8")).toBe("something else");
});

test("says when the folder does not exist", async () => {
  await expect(fileSigner(join(await keyPath(), "missing", "key"))).rejects.toMatchObject({
    code: "bad_key_file",
  });
});
