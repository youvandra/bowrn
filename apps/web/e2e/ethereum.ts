import type { Page } from "@playwright/test";

export const OWNER = "0xa8a87554d2ac470f01477d414f5f0304ea6ef9b8";
export const BURN = `0x${"b".repeat(64)}`;

interface Behaviour {
  /** Units of 0.000001 USDC. */
  usdc?: number;
  eth?: number;
  /** Which question in the wallet gets a no: the first or the second. */
  refuses?: 1 | 2;
  /** The transfer is mined but fails. */
  reverts?: boolean;
  /** The amount was approved before. */
  isApproved?: boolean;
  /** Other wallets in the same browser. */
  others?: string[];
}
export interface Sent {
  to: string;
  data: string;
}

/** An Ethereum wallet in the browser that says yes to everything, unless told otherwise. It starts on another chain. */
export async function addEthereum(page: Page, behaviour: Behaviour = {}) {
  await page.addInitScript(
    ({ usdc = 20_000_000, eth = 1, refuses, reverts, isApproved, others = [], owner, burn }) => {
      const sent: { to: string; data: string }[] = [];
      const word = (value: number) => `0x${value.toString(16).padStart(64, "0")}`;
      let chain = "0x1";
      let asked = 0;
      const hashOf = (count: number) =>
        sent[count]?.data.startsWith("0x095ea7b3") ? `0x${"a".repeat(64)}` : burn;
      const receiptOf = (hash: string) => ({
        transactionHash: hash,
        transactionIndex: "0x0",
        blockHash: word(1),
        blockNumber: "0x1",
        from: owner,
        to: owner,
        cumulativeGasUsed: "0x1",
        gasUsed: "0x1",
        effectiveGasPrice: "0x1",
        contractAddress: null,
        logs: [],
        logsBloom: `0x${"0".repeat(512)}`,
        type: "0x2",
        status: reverts && hash === burn ? "0x0" : "0x1",
      });
      const read = ({ data }: { data: string }) => {
        if (data.startsWith("0x70a08231")) return word(usdc);
        return data.startsWith("0xdd62ed3e") ? word(isApproved ? usdc : 0) : "0x";
      };
      const send = ({ to, data }: { to: string; data: string }) => {
        asked++;
        if (asked === refuses) throw Object.assign(new Error("User rejected"), { code: 4001 });
        sent.push({ to, data });
        return hashOf(sent.length - 1);
      };
      const switchTo = ({ chainId }: { chainId: string }) => {
        chain = chainId;
        return null;
      };
      // biome-ignore lint/suspicious/noExplicitAny: each method has parameters of its own.
      const methods: Record<string, (first: any) => unknown> = {
        eth_requestAccounts: () => [owner],
        eth_accounts: () => [owner],
        eth_chainId: () => chain,
        wallet_switchEthereumChain: switchTo,
        eth_getBalance: () => word(eth),
        eth_blockNumber: () => "0x2",
        eth_call: read,
        eth_sendTransaction: send,
        eth_getTransactionReceipt: receiptOf,
      };
      const answer = (method: string, params: unknown[]) => {
        const job = methods[method];
        if (!job) throw Object.assign(new Error(`${method} is not known`), { code: 4200 });
        return job(params[0]);
      };
      const provider = {
        request: async ({ method, params = [] }: { method: string; params?: unknown[] }) =>
          answer(method, params),
        on: () => undefined,
        removeListener: () => undefined,
      };
      Object.assign(globalThis, { sentOnBase: sent });
      const logo = (color: string) =>
        `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${color}"/></svg>`)}`;
      const announceOne = (name: string, index: number) =>
        dispatchEvent(
          new CustomEvent("eip6963:announceProvider", {
            detail: Object.freeze({
              info: {
                uuid: name,
                name,
                icon: logo(["orange", "purple", "black", "teal", "navy"][index] ?? "gray"),
                rdns: name,
              },
              provider,
            }),
          }),
        );
      const announce = () => ["MetaMask", ...others].forEach(announceOne);
      addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    { ...behaviour, owner: OWNER, burn: BURN },
  );
  return () => page.evaluate(() => (globalThis as unknown as { sentOnBase: Sent[] }).sentOnBase);
}
