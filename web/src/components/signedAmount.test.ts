import { describe, expect, it } from "vitest";
import { signedMoney, signedRatio, signedTone } from "./signedAmount";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

describe("signed amounts", () => {
  it("puts a plus on gains and a minus on losses, and leaves zero unsigned", () => {
    expect(signedMoney((value) => usd.format(value), 12.5)).toEqual({ text: "+$12.50", tone: "gain" });
    expect(signedMoney((value) => usd.format(value), -12.5)).toEqual({ text: "−$12.50", tone: "loss" });
    expect(signedMoney((value) => usd.format(value), 0)).toEqual({ text: "$0.00", tone: "flat" });
    expect(signedMoney((value) => usd.format(value), 0.004)).toEqual({ text: "$0.00", tone: "flat" });
  });

  it("signs return ratios the same way, including a zero return", () => {
    expect(signedRatio((value) => percent.format(value), 0.1234)).toEqual({ text: "+12.34%", tone: "gain" });
    expect(signedRatio((value) => percent.format(value), -0.05)).toEqual({ text: "−5.00%", tone: "loss" });
    expect(signedRatio((value) => percent.format(value), 0)).toEqual({ text: "0.00%", tone: "flat" });
    expect(signedTone(Number.NaN, 0.005)).toBe("flat");
  });
});
