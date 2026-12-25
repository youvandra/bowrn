// A customer's program, started and killed by testnet.ts. Every run is the same code, so a restart has to pick up
// where the last one stopped. It prints a line at each point where the parent may kill it.
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Bowrn, type Limits } from "../src/index.ts";
import { fileSigner } from "../src/node.ts";

const { BOWRN_URL = "", BOWRN_SPONSOR = "", BOWRN_LIMITS = "", FOLDER = "", SHOP = "" } = process.env;
const paymentFile = join(FOLDER, "payment.xdr");

const signer = await fileSigner(join(FOLDER, "key"));
console.log(`address ${signer.address}`);
const bowrn = new Bowrn({ url: BOWRN_URL, sponsor: BOWRN_SPONSOR });
const account = await bowrn.open({ signer, limits: JSON.parse(BOWRN_LIMITS) as Limits });
console.log("opened");
await account.waitUntilActive({ timeoutMs: 120_000 });

const saved = await readFile(paymentFile, "utf8").catch(() => undefined);
if (saved) {
  console.log("resuming");
  console.log(`paid ${JSON.stringify(await account.resumePayment(saved))}`);
} else {
  const payment = await account.preparePayment({
    to: SHOP,
    amount: "2",
    memo: { type: "text", value: "e2e" },
  });
  // Written in full under another name first, so a kill cannot leave half a payment.
  await writeFile(`${paymentFile}.new`, payment.xdr);
  await rename(`${paymentFile}.new`, paymentFile);
  const sending = payment.submit();
  console.log("sending");
  console.log(`paid ${JSON.stringify(await sending)}`);
}
