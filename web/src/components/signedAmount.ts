/**
 * Presentation-only signs for figures whose direction is already known.
 * Color comes from `.signed-gain` / `.signed-loss`, which read `--gain` / `--loss`.
 * Swap those two tokens to flip green-up and red-up. Zero stays unsigned.
 */

/** Half a displayed cent, so amounts that round to 0.00 stay unsigned. */
export const SIGNED_MONEY_EPSILON = 0.005;

/** Half of 0.01 percentage point, so ratios that round to 0.00% stay unsigned. */
export const SIGNED_RATIO_EPSILON = 0.00005;

export type SignedTone = "gain" | "loss" | "flat";

const MINUS = "−";

export function signedTone(value: number, epsilon: number): SignedTone {
  if (!Number.isFinite(value) || Math.abs(value) < epsilon) return "flat";
  return value > 0 ? "gain" : "loss";
}

export function signedClassName(tone: SignedTone): string {
  return `signed-${tone}`;
}

export function signedText(formattedAbsolute: string, tone: SignedTone): string {
  if (tone === "gain") return `+${formattedAbsolute}`;
  if (tone === "loss") return `${MINUS}${formattedAbsolute}`;
  return formattedAbsolute;
}

export function signedMoney(
  formatAbsolute: (value: number) => string,
  value: number,
): { text: string; tone: SignedTone } {
  const tone = signedTone(value, SIGNED_MONEY_EPSILON);
  return { text: signedText(formatAbsolute(Math.abs(value)), tone), tone };
}

export function signedRatio(
  formatAbsolutePercent: (ratio: number) => string,
  ratio: number,
): { text: string; tone: SignedTone } {
  const tone = signedTone(ratio, SIGNED_RATIO_EPSILON);
  return { text: signedText(formatAbsolutePercent(Math.abs(ratio)), tone), tone };
}
