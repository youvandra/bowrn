import { open, readFile } from "node:fs/promises";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { BowrnError } from "./errors.ts";
import type { Signer } from "./signer.ts";

/**
 * Keeps the key in a file only this user can read. Creates it the first time and uses the same key afterwards, so an
 * address survives a restart. Anyone who has the file controls the money: keep it out of git and back it up.
 */
export async function fileSigner(path: string): Promise<Signer> {
  const secret = (await createKey(path)) ?? (await readKey(path));
  const pair = Keypair.fromSecret(secret);
  return { address: pair.publicKey(), sign: async (hash) => pair.sign(hash) };
}

/** Returns undefined when the file already exists. */
async function createKey(path: string): Promise<string | undefined> {
  const file = await open(path, "wx", 0o600).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") return undefined;
    throw new BowrnError("bad_key_file", { detail: `cannot create ${path}`, cause: error });
  });
  if (!file) return undefined;
  try {
    const secret = Keypair.random().secret();
    await file.writeFile(`${secret}\n`);
    // On disk before an address is opened with it.
    await file.sync();
    return secret;
  } finally {
    await file.close();
  }
}

async function readKey(path: string): Promise<string> {
  const file = await open(path, "r").catch((error: unknown) => {
    throw new BowrnError("bad_key_file", { detail: `cannot read ${path}`, cause: error });
  });
  try {
    const { mode } = await file.stat();
    if (process.platform !== "win32" && (mode & 0o077) !== 0) {
      throw new BowrnError("bad_key_file", { detail: `other users can read ${path}; run chmod 600` });
    }
    const secret = (await readFile(file, "utf8")).trim();
    if (!StrKey.isValidEd25519SecretSeed(secret)) {
      throw new BowrnError("bad_key_file", { detail: `${path} holds no Stellar secret key` });
    }
    return secret;
  } finally {
    await file.close();
  }
}
