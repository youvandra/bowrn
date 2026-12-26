/** What a page says about itself to a browser's tab, a search engine and a link preview. */
export interface Page {
  title: string;
  description: string;
}

/** The pages that are not a text from `content/legal/`. */
export const PAGES = {
  "/": {
    title: "bowrn · The USDC wallet on Stellar that’s born open",
    description:
      "bowrn is a USDC wallet on Stellar that is born open. A new address accepts USDC from the first minute, with no XLM on it.",
  },
  "/docs": {
    title: "Docs · bowrn",
    description:
      "The whole documentation of the bowrn SDK as one prompt for your agent, a program that runs in the page, and help.",
  },
  "/guides": {
    title: "Guides · bowrn",
    description:
      "Short answers about USDC on Stellar: receiving it without XLM, failed withdrawals, the reserve, memos, and opening addresses for users.",
  },
  "/status": {
    title: "Status · bowrn",
    description:
      "Whether the bowrn service and Stellar answer right now, and whether new addresses can open.",
  },
} as const satisfies Record<string, Page>;
