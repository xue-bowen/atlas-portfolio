import { formatShareQuantity, formattersFor } from "../../i18n/format";
import { messageRef, type MessageRef } from "../../i18n/translate";
import type { OptionLedgerEvent } from "../ledger";
import type { OptionContract } from "./optionContract";

// Money uses fixed currency symbols in every language, so it can be formatted here.
const money = (value: number) => formattersFor("en").money(value, "USD");

export function formatStrike(strike: number): string {
  return String(Math.round(strike * 1000) / 1000);
}

/** `AAPL 2026-12-18 200 Call` / `AAPL 2026-12-18 200 认购`. */
export function optionContractRef(contract: OptionContract): MessageRef {
  return messageRef(
    contract.multiplier === 100 ? "options.contractLabel" : "options.contractLabelMultiplier",
    {
      underlying: contract.underlying,
      expiry: contract.expiry,
      strike: formatStrike(contract.strike),
      right: messageRef(contract.right === "CALL" ? "options.right.CALL" : "options.right.PUT"),
      multiplier: contract.multiplier,
    },
  );
}

/** Language-neutral one-line description of an option event (ledger lists, previews, cash history). */
export function describeOptionEventRef(event: OptionLedgerEvent): MessageRef {
  const contract = optionContractRef(event);
  switch (event.type) {
    case "OPTION_TRADE":
      return messageRef("options.describe.trade", {
        action: messageRef(`options.action.${event.action}`),
        contracts: event.contracts,
        contract,
        premium: money(event.premiumUsd),
      });
    case "OPTION_EXPIRATION":
      return messageRef("options.describe.expiration", { contracts: event.contracts, contract });
    case "OPTION_EXERCISE":
    case "OPTION_ASSIGNMENT": {
      const shares = event.contracts * event.multiplier;
      const buys = (event.type === "OPTION_EXERCISE") === (event.right === "CALL");
      return messageRef(
        event.type === "OPTION_EXERCISE" ? "options.describe.exercise" : "options.describe.assignment",
        {
          contracts: event.contracts,
          contract,
          shareMove: messageRef(buys ? "options.describe.sharesBought" : "options.describe.sharesSold", {
            shares: formatShareQuantity(shares),
            symbol: event.underlying,
            strike: money(event.strike),
          }),
        },
      );
    }
  }
}
