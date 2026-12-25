import { type Signer, TESTNET } from "@bowrn/sdk";
import { Account, type Operation, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { signTransaction } from "../../../../packages/sdk/src/signer.ts";
import type { World } from "./world.ts";

/** Sends operations from an address the way its owner can: with someone else paying the network fee. */
export async function sendAs(signer: Signer, world: World, operation: ReturnType<typeof Operation.payment>) {
  const { sequence = "0" } = (await world.ledger.account(signer.address)) ?? {};
  const transaction: Transaction = new TransactionBuilder(new Account(signer.address, sequence), {
    fee: "100",
    networkPassphrase: TESTNET.passphrase,
  })
    .addOperation(operation)
    .setTimeout(60)
    .build();
  await signTransaction(signer, transaction);
  const outer = TransactionBuilder.buildFeeBumpTransaction(
    world.sponsor,
    "1000",
    transaction,
    TESTNET.passphrase,
  );
  outer.sign(world.sponsor);
  return world.ledger.submit(outer);
}
