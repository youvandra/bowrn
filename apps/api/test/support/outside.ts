import { writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { Decrypter, generateX25519Identity, identityToRecipient } from "age-encryption";

interface Received {
  path: string;
  authorization: string;
  body: Buffer;
}

/** Something outside the server that takes files or calls, and can be down. */
export class Outside {
  readonly received: Received[] = [];
  down = false;
  readonly #server: Server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    if (!this.down) {
      const { url: path = "", headers } = request;
      this.received.push({ path, authorization: headers.authorization ?? "", body: Buffer.concat(chunks) });
    }
    response.writeHead(this.down ? 503 : 200).end();
  });

  async start(): Promise<string> {
    await new Promise<void>((resolve) => this.#server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }
  async stop() {
    this.#server.closeAllConnections();
    await new Promise((resolve) => this.#server.close(resolve));
  }
}

/** A bucket, and the settings that send copies there. `open` does what the owner does with the secret key. */
export async function createStorage(folder: string) {
  const storage = new Outside();
  const url = await storage.start();
  const identity = await generateX25519Identity();
  const keyFile = join(folder, "storage");
  await writeFile(keyFile, "AKIAEXAMPLE:example\n", { mode: 0o600 });
  const settings = {
    BOWRN_BACKUP_URL: `${url}/bucket/testnet`,
    BOWRN_BACKUP_KEY_FILE: keyFile,
    BOWRN_BACKUP_RECIPIENT: await identityToRecipient(identity),
  };
  const open = async (path: string) => {
    const decrypter = new Decrypter();
    decrypter.addIdentity(identity);
    const last = storage.received.at(-1);
    if (!last) throw new Error("There is no copy.");
    await writeFile(path, await decrypter.decrypt(last.body), { mode: 0o600 });
  };
  return { storage, settings, open };
}
