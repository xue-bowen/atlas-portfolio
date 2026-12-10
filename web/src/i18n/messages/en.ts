import { optionsEn } from "./options.en";

/**
 * English is the source of truth for message keys. `zh-Hans.ts` is typed
 * against `Messages`, so a missing or extra key there fails the build.
 * Placeholders are written `{name}` and must match in every language.
 */
export const en = {
  app: {
    name: "Atlas Portfolio",
    loadingLedger: "Loading your local ledger…",
  },
  nav: {
    primary: "Primary navigation",
    mobile: "Mobile navigation",
    dashboard: "Dashboard",
    portfolio: "Portfolio",
    transactions: "Transactions",
    cash: "Cash",
    performance: "Performance",
    marketData: "Market Data",
    settings: "Settings",
    more: "More",
    addTransaction: "Add transaction",
  },
  language: {
    // Deliberately bilingual in both dictionaries so it can be found from either language.
    heading: "Language / 语言",
    description:
      "Choose the interface language. The choice is saved only in this browser and does not change your ledger or backups.",
  },
  recovery: {
    title: "Local ledger needs recovery",
    notReplaced: "The existing browser data has not been replaced.",
    restoreBackup: "Restore a valid Atlas JSON backup",
  },
  options: optionsEn,
};

export type Messages = typeof en;
