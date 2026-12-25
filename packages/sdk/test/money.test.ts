import { describe, expect, test } from "vitest";
import { fromUnits, parseAmount, toUnits } from "../src/money.ts";

describe("amounts", () => {
  test.each([
    ["8", 80_000_000n],
    ["8.5", 85_000_000n],
    ["0.0000001", 1n],
    ["0", 0n],
    ["922337203685.4775807", 9_223_372_036_854_775_807n],
  ])("reads %s", (text, units) => {
    expect(parseAmount(text)).toBe(units);
  });

  test.each([
    "",
    " 8",
    "8 ",
    "-1",
    "+1",
    ".5",
    "8.",
    "1e3",
    "1,5",
    "0x10",
    "0.00000001",
    "NaN",
    "٣",
    "8\n",
    "922337203685.4775808",
    "9999999999999",
  ])("refuses %j", (text) => {
    expect(parseAmount(text)).toBeUndefined();
    expect(() => toUnits(text)).toThrow(RangeError);
  });

  test("writes seven decimals and reads them back", () => {
    expect(fromUnits(1n)).toBe("0.0000001");
    expect(fromUnits(47_500_000n)).toBe("4.7500000");
    expect(toUnits(fromUnits(123_456_789n))).toBe(123_456_789n);
    expect(() => fromUnits(-1n)).toThrow(RangeError);
  });
});
