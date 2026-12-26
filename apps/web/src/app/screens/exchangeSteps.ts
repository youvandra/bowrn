export const EXCHANGE_STEPS = [
  { title: "Choose Withdraw, then USDC", text: "In your exchange’s app or website." },
  {
    title: "Choose the Stellar network",
    text: "Some exchanges call it XLM. If it is missing, stop: other networks cannot reach this address.",
  },
  { title: "Paste your bowrn address", text: "Compare every group. No memo is needed." },
  {
    title: "Send a small amount first",
    text: "Your exchange sets its own minimum and fee. At least 0.25 USDC has to arrive.",
  },
  { title: "Allow time", text: "An exchange can hold a withdrawal to a new address for a day or more." },
] as const;
