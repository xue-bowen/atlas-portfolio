import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import "./App.css";
import { CnyNavChart } from "./components/CnyNavChart";
import { TransactionEditor } from "./components/TransactionEditor";
import { StockSplitForm } from "./components/StockSplitForm";
import { AutoSplitFixtureScreen, AutoSplitNotices } from "./components/AutoSplitNotices";
import { AutoSplitSettings } from "./components/AutoSplitSettings";
import { UsdTwrChart } from "./components/UsdTwrChart";
import { UsdCashHistoryTable } from "./components/UsdCashHistoryTable";
import { LedgerEventList } from "./components/LedgerEventList";
import { HoldingsList } from "./components/HoldingsList";
import {
  describeSecurityQuoteStatus,
  type PositionQuoteState,
  type PositionQuoteStates,
} from "./components/holdingQuoteAlert";
import { loadBenchmarkAdjustedReturns } from "./data/loadBenchmarkAdjustedReturns";
import { HistoryIssueList } from "./components/HistoryIssueList";
import {
  historicalPerformanceEndDate,
  type HistoricalPerformanceSources,
} from "./data/calculateHistoricalPerformance";
import { RangeHistoricalFxSource } from "./data/rangeHistoricalFxSource";
import { useHistoricalPerformance } from "./useHistoricalPerformance";
import { parseLedgerCsv } from "./data/parseLedgerCsv";
import { replaceLedgerEvent } from "./domain/editLedgerEvent";
import {
  CachedFxRateService,
  type FxRateResolution,
} from "./data/cachedFxRateService";
import { CachedSecurityQuoteService } from "./data/cachedSecurityQuoteService";
import {
  parsePortfolioBackup,
  serializePortfolioBackup,
} from "./data/ledgerStorage";
import { IndexedDbLedgerStore } from "./data/indexedDbLedgerStore";
import { IndexedDbImportedMarketPriceStore } from "./data/importedMarketPriceStore";
import { ImportedFirstHistoricalQuoteSource } from "./data/importedFirstHistoricalQuoteSource";
import { IndexedDbMarketDataCache } from "./data/marketDataCache";
import {
  LEDGER_MIGRATION_MARKER_KEY,
  loadOrMigrateLedger,
  type LedgerLoadResult,
} from "./data/migrateLegacyLedger";
import { EastmoneyUsEodProvider } from "./data/providers/eastmoneyUsEodProvider";
import { EastmoneyBenchmarkPriceSource } from "./data/providers/eastmoneyBenchmarkPriceSource";
import { YahooFinanceDailyProvider } from "./data/providers/yahooFinanceDailyProvider";
import { etfHoldingsEndpointFromBridge } from "./data/etfHoldings";
import { FallbackSecurityQuoteProvider } from "./data/providers/fallbackSecurityQuoteProvider";
import { FrankfurterFxProvider } from "./data/providers/frankfurterFxProvider";
import {
  historicalPositionSymbolsFromLedger,
  lookupUnmappedSecurityProfiles,
  mergeLookedUpProfiles,
  unattemptedUnmappedSymbols,
} from "./data/autoSaveSecurityProfiles";
import {
  lookupYahooSecurity,
  type YahooSecurityLookupResult,
} from "./data/yahooSecurityLookup";
import {
  clearSecurityProfiles,
  loadSecurityProfileRegistry,
  saveSecurityProfiles,
} from "./data/securityProfileStorage";
import { calculateBalances } from "./domain/calculateBalances";
import { calculateCashValuation } from "./domain/calculateCashValuation";
import {
  calculateCurrentCnyPerformance,
  type CurrentCnyPerformanceUnavailableReason,
} from "./domain/calculateCurrentCnyPerformance";
import { calculateUsdCashHistory } from "./domain/calculateUsdCashHistory";
import {
  calculateHoldingsValuation,
  type PositionSecurityMapping,
} from "./domain/calculateHoldingsValuation";
import {
  calculatePortfolioValuation,
  type PortfolioValuationUnavailableReason,
} from "./domain/calculatePortfolioValuation";
import type { Currency, LedgerEvent } from "./domain/ledger";
import type { FxRateRequest, MarketDataAssetType } from "./domain/marketData";
import { removeLedgerEvent } from "./domain/removeLedgerEvent";
import { previewLedgerMerge, type LedgerMergePreview } from "./domain/previewLedgerMerge";
import { completedUsCloseDate } from "./domain/completedUsCloseDate";
import { addStockSplitEvent } from "./domain/addStockSplitEvent";
import { buildAutoSplitEvent, type AutoSplitCandidate, type SplitConfirmation } from "./domain/splitCandidates";
import {
  ignoreAutoSplit,
  loadAutoSplitPreferences,
  restoreAutoSplit,
  saveAutoSplitPreferences,
  setAutoSplitEnabled,
  type AutoSplitPreferences,
} from "./data/autoSplitPreferences";
import { autoSplitCheckDate, checkAutoSplits, consecutiveClosesSuggestSplit } from "./data/checkAutoSplits";
import { LanguageToggle } from "./components/LanguageToggle";
import {
  SecurityProfileForm,
  type SecurityProfileLookupStatus,
} from "./components/SecurityProfileForm";
import { NavLinks } from "./components/navigation";
import { useActiveSection } from "./components/useActiveSection";
import { describeEvent } from "./components/describeEvent";
import { signedClassName, signedRatio } from "./components/signedAmount";
import type { MessageKey } from "./i18n/messages";
import { messageRef, type MessageRef } from "./i18n/translate";
import { failureRef, providerErrorRef, providerNameRef } from "./i18n/errorMessage";
import { useI18n } from "./i18n/useI18n";
import { isOptionEvent } from "./domain/ledger";
import { calculateOptionsValuation } from "./domain/options/calculateOptionsValuation";
import { OptionTradeForm } from "./components/options/OptionTradeForm";
import { OptionSettlementForm } from "./components/options/OptionSettlementForm";
import { OptionPositionsPanel } from "./components/options/OptionPositionsPanel";
import { OptionsValueTile } from "./components/options/OptionsValueTile";
import { useOptionMarks } from "./components/options/useOptionMarks";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const cny = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY",
});

const hkd = new Intl.NumberFormat("en-HK", {
  style: "currency",
  currency: "HKD",
});

const currencyFormatters: Record<Currency, Intl.NumberFormat> = {
  CNY: cny,
  HKD: hkd,
  USD: usd,
};

const fxRateNumber = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 4,
  maximumFractionDigits: 6,
});

const percentage = new Intl.NumberFormat("en-US", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function signedPercent(ratio: number) {
  return signedRatio((value) => percentage.format(value), ratio);
}

type ValuationFxKey = "USD_CNY" | "HKD_CNY";

const valuationFxRequests: Array<{
  key: ValuationFxKey;
  label: string;
  request: FxRateRequest;
}> = [
  {
    key: "USD_CNY",
    label: "USD/CNY",
    request: { pair: { baseCurrency: "USD", quoteCurrency: "CNY" } },
  },
  {
    key: "HKD_CNY",
    label: "HKD/CNY",
    request: { pair: { baseCurrency: "HKD", quoteCurrency: "CNY" } },
  },
];

const frankfurterFxProvider = new FrankfurterFxProvider();
const valuationFxService = new CachedFxRateService(
  new IndexedDbMarketDataCache(),
  frankfurterFxProvider,
);

const holdingsMarketDataCache = new IndexedDbMarketDataCache();
const importedMarketPriceStore = new IndexedDbImportedMarketPriceStore();
const personalLedgerStore = new IndexedDbLedgerStore();

const yahooBridgeUrl = import.meta.env.VITE_YAHOO_BRIDGE_URL?.trim() ||
  (import.meta.env.DEV ? "/api/yahoo-chart" : "");
const etfHoldingsEndpoint = etfHoldingsEndpointFromBridge(yahooBridgeUrl, import.meta.env.DEV);

function automaticMarketSources() {
  const yahoo = yahooBridgeUrl ? new YahooFinanceDailyProvider(yahooBridgeUrl) : undefined;
  const eastmoney = new EastmoneyUsEodProvider();
  return {
    quotes: yahoo ? new FallbackSecurityQuoteProvider(yahoo, eastmoney) : eastmoney,
    adjustedPrices: yahoo,
  };
}

/** Fresh market-data sources for one history calculation over [startDate, endDate]. */
function createHistoricalPerformanceSources(
  startDate: string,
  endDate: string,
): HistoricalPerformanceSources {
  const sources = automaticMarketSources();
  const quoteService = new CachedSecurityQuoteService(
    holdingsMarketDataCache,
    sources.quotes,
  );
  return {
    fxSource: new RangeHistoricalFxSource(
      startDate,
      endDate,
      frankfurterFxProvider,
      valuationFxService,
    ),
    quoteSource: new ImportedFirstHistoricalQuoteSource(
      importedMarketPriceStore,
      quoteService,
    ),
    loadBenchmarks: (start, end, seriesDates) =>
      loadBenchmarkAdjustedReturns(
        start,
        end,
        importedMarketPriceStore,
        [
          ...(sources.adjustedPrices ? [sources.adjustedPrices] : []),
          new EastmoneyBenchmarkPriceSource(start, end),
        ],
        seriesDates,
      ),
  };
}

type ValuationFxRates = Partial<Record<ValuationFxKey, FxRateResolution>>;

type ExpenseCategory = "ADR_FEE" | "OTHER";

type TransactionEntryType =
  | "OPTION_TRADE"
  | "OPTION_SETTLEMENT"
  | "BUY"
  | "SELL"
  | "CNY_DEPOSIT"
  | "CNY_WITHDRAWAL"
  | "FX_TO_USD"
  | "DIVIDEND"
  | "INTEREST"
  | "FEE"
  | "IN_KIND_CONTRIBUTION";

const transactionEntryOptions: Array<{
  type: TransactionEntryType;
  labelKey: MessageKey;
}> = [
  { type: "BUY", labelKey: "buy.heading" },
  { type: "SELL", labelKey: "sell.heading" },
  { type: "OPTION_TRADE", labelKey: "options.entry.trade" },
  { type: "OPTION_SETTLEMENT", labelKey: "options.entry.settlement" },
  {
    type: "CNY_DEPOSIT",
    labelKey: "deposit.heading",
  },
  {
    type: "CNY_WITHDRAWAL",
    labelKey: "withdrawal.heading",
  },
  {
    type: "FX_TO_USD",
    labelKey: "conversion.heading",
  },
  {
    type: "DIVIDEND",
    labelKey: "eventType.DIVIDEND",
  },
  {
    type: "INTEREST",
    labelKey: "interest.heading",
  },
  { type: "FEE", labelKey: "expense.heading" },
  {
    type: "IN_KIND_CONTRIBUTION",
    labelKey: "eventType.IN_KIND_CONTRIBUTION",
  },
];

type InKindContributionValueState =
  | { status: "LOADING"; inputKey: string }
  | { status: "RESOLVED"; inputKey: string; valueCny: number }
  | { status: "ERROR"; inputKey: string; error: MessageRef };

type InKindContributionValueStates = Record<
  string,
  InKindContributionValueState
>;

type PendingLedgerMerge = {
  fileName: string;
  incoming: LedgerEvent[];
  preview: LedgerMergePreview;
  sourceLedger: LedgerEvent[];
  ignoredProfileCount: number;
};

function describeFxStatus(resolution: FxRateResolution): MessageRef {
  const status = messageRef(
    resolution.status === "PROVIDER_FRESH"
      ? "dataStatus.providerFresh"
      : resolution.status === "CACHE_FRESH"
        ? "dataStatus.cacheFresh"
        : "dataStatus.staleFallback",
  );

  return resolution.refreshError
    ? messageRef("dataStatus.refreshFailed", { status })
    : status;
}

function createLedgerEventId(prefix: string): string {
  return `${prefix}-${Date.now()}`;
}

const portfolioValuationReasonKey = (reason: PortfolioValuationUnavailableReason): MessageKey =>
  reason === "OPTION_MARK_MISSING" ? "options.valuation.reasonMarkMissing" : `valuation.reason.${reason}`;

const performanceUnavailableReasonKey = (reason: CurrentCnyPerformanceUnavailableReason): MessageKey =>
  `performance.reason.${reason}`;

function currentLocalDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function previousLocalDate(): string {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return currentLocalDate(yesterday);
}

function inKindContributionInputKey(
  event: Extract<LedgerEvent, { type: "IN_KIND_CONTRIBUTION" }>,
): string {
  return `${event.occurredAt}:${event.quantity}:${event.priceUsd}`;
}

function usdCashFlowInputKey(
  event: Extract<LedgerEvent, { type: "USD_DEPOSIT" | "USD_WITHDRAWAL" }>,
): string {
  return `${event.occurredAt}:${event.amountUsd}`;
}

type CashFlowCurrency = "CNY" | "USD";

export default function App() {
  const { t, tRef, tNodes, fmt } = useI18n();
  const joinWithAnd = (items: readonly string[]): string =>
    items.reduce((joined, item) => (joined ? t("common.listAnd", { first: joined, second: item }) : item), "");
  const [ledger, setLedger] = useState<LedgerEvent[]>([]);
  const [isPersonalLedger, setIsPersonalLedger] = useState(false);
  const [ledgerLoadState, setLedgerLoadState] = useState<
    { status: "LOADING" } | { status: "READY" } | { status: "ERROR"; message: MessageRef }
  >({ status: "LOADING" });
  const initialLedgerLoadPromise = useRef<Promise<LedgerLoadResult> | null>(null);
  const ledgerWriteInFlight = useRef(false);
  const [depositDate, setDepositDate] = useState(currentLocalDate);
  const [depositAmount, setDepositAmount] = useState("");
  const [depositCurrency, setDepositCurrency] = useState<CashFlowCurrency>("CNY");
  const [depositNote, setDepositNote] = useState("");
  const [withdrawalDate, setWithdrawalDate] = useState(currentLocalDate);
  const [withdrawalAmount, setWithdrawalAmount] = useState("");
  const [withdrawalCurrency, setWithdrawalCurrency] = useState<CashFlowCurrency>("CNY");
  const [withdrawalNote, setWithdrawalNote] = useState("");
  const [fxDate, setFxDate] = useState(currentLocalDate);
  const [fxAmountCny, setFxAmountCny] = useState("");
  const [fxAmountUsd, setFxAmountUsd] = useState("");
  const [fxNote, setFxNote] = useState("");
  const [buyDate, setBuyDate] = useState(currentLocalDate);
  const [buySymbol, setBuySymbol] = useState("");
  const [buyQuantity, setBuyQuantity] = useState("");
  const [buyPriceUsd, setBuyPriceUsd] = useState("");
  const [buyFeeUsd, setBuyFeeUsd] = useState("0");
  const [buyNote, setBuyNote] = useState("");
  const [cashbackDate, setCashbackDate] = useState(currentLocalDate);
  const [cashbackSymbol, setCashbackSymbol] = useState("");
  const [cashbackQuantity, setCashbackQuantity] = useState("");
  const [cashbackPriceUsd, setCashbackPriceUsd] = useState("");
  const [cashbackNote, setCashbackNote] = useState("");
  const [sellDate, setSellDate] = useState(currentLocalDate);
  const [sellSymbol, setSellSymbol] = useState("");
  const [sellQuantity, setSellQuantity] = useState("");
  const [sellPriceUsd, setSellPriceUsd] = useState("");
  const [sellFeeUsd, setSellFeeUsd] = useState("0");
  const [sellNote, setSellNote] = useState("");
  const [dividendDate, setDividendDate] = useState(currentLocalDate);
  const [dividendSymbol, setDividendSymbol] = useState("");
  const [dividendGrossAmountUsd, setDividendGrossAmountUsd] = useState("");
  const [dividendWithholdingTaxUsd, setDividendWithholdingTaxUsd] =
    useState("0");
  const [dividendPaymentMethod, setDividendPaymentMethod] = useState("CASH");
  const [dividendReinvestmentPriceUsd, setDividendReinvestmentPriceUsd] =
    useState("");
  const [dividendNote, setDividendNote] = useState("");
  const [interestDate, setInterestDate] = useState(currentLocalDate);
  const [interestCurrency, setInterestCurrency] = useState<Currency>("USD");
  const [interestAmount, setInterestAmount] = useState("");
  const [interestNote, setInterestNote] = useState("");
  const [expenseDate, setExpenseDate] = useState(currentLocalDate);
  const [expenseCategory, setExpenseCategory] =
    useState<ExpenseCategory>("ADR_FEE");
  const [expenseAmountUsd, setExpenseAmountUsd] = useState("");
  const [expenseNote, setExpenseNote] = useState("");
  const [selectedTransactionType, setSelectedTransactionType] =
    useState<TransactionEntryType | "">("");
  const [selectedLedgerEventId, setSelectedLedgerEventId] = useState<
    string | null
  >(null);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [isMoreNavigationOpen, setIsMoreNavigationOpen] = useState(false);
  const [message, setMessage] = useState<MessageRef | null>(null);
  const [autoSplitPreferences, setAutoSplitPreferences] = useState<AutoSplitPreferences>(loadAutoSplitPreferences);
  const autoSplitPreferencesRef = useRef(autoSplitPreferences);
  useEffect(() => {
    autoSplitPreferencesRef.current = autoSplitPreferences;
  }, [autoSplitPreferences]);
  const autoSplitLock = useRef(false);
  const forceQuotesAfterSplit = useRef(false);
  const [appliedSplits, setAppliedSplits] = useState<AutoSplitCandidate[]>([]);
  const [pendingLedgerMerge, setPendingLedgerMerge] = useState<PendingLedgerMerge | null>(null);
  const [ledgerMergeError, setLedgerMergeError] = useState<MessageRef | null>(null);
  const [securityProfileRegistry, setSecurityProfileRegistry] = useState(
    loadSecurityProfileRegistry,
  );
  const [profilePositionSymbol, setProfilePositionSymbol] = useState("");
  const [profileProviderSymbol, setProfileProviderSymbol] = useState("");
  const [profileExchange, setProfileExchange] = useState("");
  const [profileAssetType, setProfileAssetType] =
    useState<MarketDataAssetType>("STOCK");
  const [profileLookupStatus, setProfileLookupStatus] =
    useState<SecurityProfileLookupStatus>("idle");
  const [profileLookupName, setProfileLookupName] = useState<string>();
  const profileLookupRequestId = useRef(0);
  const securityProfileRegistryRef = useRef(securityProfileRegistry);
  const attemptedAutoProfileSymbols = useRef(new Set<string>());
  const autoSaveUnmappedProfilesQueue = useRef(Promise.resolve());
  const autoSaveUnmappedProfilesRef = useRef<(symbols: readonly string[]) => Promise<number>>(
    async () => 0,
  );
  const [positionQuoteStates, setPositionQuoteStates] =
    useState<PositionQuoteStates>({});
  const holdingsQuoteRequestId = useRef(0);
  const [valuationFxRates, setValuationFxRates] =
    useState<ValuationFxRates>({});
  const [isValuationFxLoading, setIsValuationFxLoading] = useState(false);
  const [valuationFxErrors, setValuationFxErrors] = useState<MessageRef[]>([]);
  const [inKindContributionValueStates, setInKindContributionValueStates] =
    useState<InKindContributionValueStates>({});
  const inKindContributionValueRequestId = useRef(0);
  const [usdCashFlowValueStates, setUsdCashFlowValueStates] =
    useState<InKindContributionValueStates>({});
  const usdCashFlowValueRequestId = useRef(0);

  useEffect(() => {
    let active = true;
    initialLedgerLoadPromise.current ??= loadOrMigrateLedger(
      personalLedgerStore,
      window.localStorage,
    );
    void initialLedgerLoadPromise.current.then(
      (result) => {
        if (!active) return;
        setLedger(result.ledger);
        setIsPersonalLedger(result.status === "PERSONAL");
        setLedgerLoadState({ status: "READY" });
      },
      (error: unknown) => {
        if (!active) return;
        setLedgerLoadState({
          status: "ERROR",
          message: failureRef(error, "errors.ledgerLoad"),
        });
      },
    );
    return () => { active = false; };
  }, []);

  const refreshValuationFxRates = useCallback(
    async (forceRefresh: boolean) => {
      setIsValuationFxLoading(true);
      setValuationFxErrors([]);

      const results = await Promise.all(
        valuationFxRequests.map(async (item) => {
          try {
            const resolution = await valuationFxService.getFxRate(
              item.request,
              { forceRefresh },
            );

            return { item, resolution };
          } catch (error) {
            return {
              item,
              error: failureRef(error, "errors.valuationFx", "errors.detail"),
            };
          }
        }),
      );

      setValuationFxRates((currentRates) => {
        const nextRates = { ...currentRates };

        for (const result of results) {
          if ("resolution" in result) {
            nextRates[result.item.key] = result.resolution;
          }
        }

        return nextRates;
      });

      const errors = results
        .flatMap((result) => result.error
          ? [messageRef("errors.labelled", { label: result.item.label, detail: result.error })]
          : []);

      setValuationFxErrors(errors);
      setIsValuationFxLoading(false);
    },
    [],
  );

  useEffect(() => {
    const refreshTimer = window.setTimeout(() => {
      void refreshValuationFxRates(false);
    }, 0);

    return () => window.clearTimeout(refreshTimer);
  }, [refreshValuationFxRates]);

  useEffect(() => {
    const requestId = inKindContributionValueRequestId.current + 1;
    inKindContributionValueRequestId.current = requestId;
    const inKindContributions = ledger.filter(
      (event) => event.type === "IN_KIND_CONTRIBUTION",
    );
    const loadTimer = window.setTimeout(() => {
      if (inKindContributions.length === 0) {
        setInKindContributionValueStates({});
        return;
      }

      setInKindContributionValueStates(
        Object.fromEntries(
          inKindContributions.map((event) => [
            event.id,
            {
              status: "LOADING",
              inputKey: inKindContributionInputKey(event),
            },
          ]),
        ),
      );

      void Promise.all(
        inKindContributions.map(async (event) => {
          try {
            const resolution = await valuationFxService.getFxRate({
              pair: { baseCurrency: "USD", quoteCurrency: "CNY" },
              date: event.occurredAt,
            });
            return {
              eventId: event.id,
              state: {
                status: "RESOLVED" as const,
                inputKey: inKindContributionInputKey(event),
                valueCny:
                  event.quantity * event.priceUsd * resolution.rate.rate,
              },
            };
          } catch (error) {
            return {
              eventId: event.id,
              state: {
                status: "ERROR" as const,
                inputKey: inKindContributionInputKey(event),
                error: failureRef(error, "errors.historicalFx"),
              },
            };
          }
        }),
      ).then((results) => {
        if (inKindContributionValueRequestId.current !== requestId) {
          return;
        }

        setInKindContributionValueStates(
          Object.fromEntries(
            results.map((result) => [result.eventId, result.state]),
          ),
        );
      });
    }, 0);

    return () => {
      window.clearTimeout(loadTimer);
      if (inKindContributionValueRequestId.current === requestId) {
        inKindContributionValueRequestId.current += 1;
      }
    };
  }, [ledger]);

  useEffect(() => {
    const requestId = usdCashFlowValueRequestId.current + 1;
    usdCashFlowValueRequestId.current = requestId;
    const usdCashFlows = ledger.filter(
      (event): event is Extract<LedgerEvent, { type: "USD_DEPOSIT" | "USD_WITHDRAWAL" }> =>
        event.type === "USD_DEPOSIT" || event.type === "USD_WITHDRAWAL",
    );
    const loadTimer = window.setTimeout(() => {
      if (usdCashFlows.length === 0) {
        setUsdCashFlowValueStates({});
        return;
      }

      setUsdCashFlowValueStates(
        Object.fromEntries(
          usdCashFlows.map((event) => [
            event.id,
            {
              status: "LOADING",
              inputKey: usdCashFlowInputKey(event),
            },
          ]),
        ),
      );

      void Promise.all(
        usdCashFlows.map(async (event) => {
          try {
            const resolution = await valuationFxService.getFxRate({
              pair: { baseCurrency: "USD", quoteCurrency: "CNY" },
              date: event.occurredAt,
            });
            return {
              eventId: event.id,
              state: {
                status: "RESOLVED" as const,
                inputKey: usdCashFlowInputKey(event),
                valueCny: event.amountUsd * resolution.rate.rate,
              },
            };
          } catch (error) {
            return {
              eventId: event.id,
              state: {
                status: "ERROR" as const,
                inputKey: usdCashFlowInputKey(event),
                error: failureRef(error, "errors.historicalFx"),
              },
            };
          }
        }),
      ).then((results) => {
        if (usdCashFlowValueRequestId.current !== requestId) {
          return;
        }

        setUsdCashFlowValueStates(
          Object.fromEntries(
            results.map((result) => [result.eventId, result.state]),
          ),
        );
      });
    }, 0);

    return () => {
      window.clearTimeout(loadTimer);
      if (usdCashFlowValueRequestId.current === requestId) {
        usdCashFlowValueRequestId.current += 1;
      }
    };
  }, [ledger]);

  const balances = calculateBalances(ledger);
  const batchImportBalances = pendingLedgerMerge
    ? calculateBalances(pendingLedgerMerge.preview.ledger)
    : null;
  const openPositionSymbols = new Set(
    balances.positions.map((position) => position.symbol.toUpperCase()),
  );
  const historicalPositionSymbols = [
    ...new Set(
      ledger.flatMap((event) =>
        event.type === "BUY" ||
        event.type === "SELL" ||
        event.type === "IN_KIND_CONTRIBUTION"
          ? [event.symbol.toUpperCase()]
          : [],
      ),
    ),
  ].sort((left, right) => left.localeCompare(right));
  const securityProfiles = securityProfileRegistry.profiles;
  const optionMarks = useOptionMarks(ledger.some(isOptionEvent));
  const historyEndingDate = historicalPerformanceEndDate(previousLocalDate(), completedUsCloseDate());
  const { view: historyView, recalculate: recalculateHistory } = useHistoricalPerformance({
    ledger,
    profiles: securityProfiles,
    endingDate: historyEndingDate,
    optionMarks: optionMarks.marks,
    enabled:
      isPersonalLedger &&
      ledgerLoadState.status === "READY" &&
      ledger.length > 0,
    createSources: createHistoricalPerformanceSources,
  });
  const resolvedSecurityQuotes = Object.values(positionQuoteStates)
    .filter(
      (state): state is Extract<PositionQuoteState, { status: "RESOLVED" }> =>
        state.status === "RESOLVED",
    )
    .map((state) => state.resolution.quote);
  const holdingsValuation = calculateHoldingsValuation(
    balances.positions,
    securityProfiles,
    resolvedSecurityQuotes,
  );
  const cashValuation = calculateCashValuation({
    cnyCash: balances.cnyCash,
    hkdCash: balances.hkdCash,
    usdCash: balances.usdCash,
    hkdCnyRate: valuationFxRates.HKD_CNY?.rate.rate,
    usdCnyRate: valuationFxRates.USD_CNY?.rate.rate,
  });
  const optionsValuation = calculateOptionsValuation({
    optionPositions: balances.optionPositions,
    stockPositions: balances.positions,
    usdCash: balances.usdCash,
    date: currentLocalDate(),
    ledger,
    marks: optionMarks.marks,
    securityMappings: securityProfiles,
    securityQuotes: resolvedSecurityQuotes,
  });
  const portfolioValuation = calculatePortfolioValuation({
    cashValuation,
    holdingsValuation,
    optionsValuation,
    usdCnyRate: valuationFxRates.USD_CNY?.rate.rate,
  });
  const performanceAsOfDate = [
    currentLocalDate(),
    ...ledger.map((event) => event.occurredAt),
  ]
    .sort((left, right) => left.localeCompare(right))
    .at(-1)!;
  const currentInKindContributionInputKeys = new Map(
    ledger.flatMap((event) =>
      event.type === "IN_KIND_CONTRIBUTION"
        ? [[event.id, inKindContributionInputKey(event)] as const]
        : [],
    ),
  );
  const resolvedInKindContributionValues = Object.entries(
    inKindContributionValueStates,
  ).flatMap(([eventId, state]) =>
    state.status === "RESOLVED" &&
    currentInKindContributionInputKeys.get(eventId) === state.inputKey
      ? [{ eventId, valueCny: state.valueCny }]
      : [],
  );
  const isInKindContributionValueLoading = Object.entries(
    inKindContributionValueStates,
  ).some(
    ([eventId, state]) =>
      state.status === "LOADING" &&
      currentInKindContributionInputKeys.get(eventId) === state.inputKey,
  );
  const hasInKindContributionValueError = Object.entries(
    inKindContributionValueStates,
  ).some(
    ([eventId, state]) =>
      state.status === "ERROR" &&
      currentInKindContributionInputKeys.get(eventId) === state.inputKey,
  );
  const currentUsdCashFlowInputKeys = new Map(
    ledger.flatMap((event) =>
      event.type === "USD_DEPOSIT" || event.type === "USD_WITHDRAWAL"
        ? [[event.id, usdCashFlowInputKey(event)] as const]
        : [],
    ),
  );
  const resolvedUsdCashFlowValues = Object.entries(
    usdCashFlowValueStates,
  ).flatMap(([eventId, state]) =>
    state.status === "RESOLVED" &&
    currentUsdCashFlowInputKeys.get(eventId) === state.inputKey
      ? [{ eventId, valueCny: state.valueCny }]
      : [],
  );
  const isUsdCashFlowValueLoading = Object.entries(
    usdCashFlowValueStates,
  ).some(
    ([eventId, state]) =>
      state.status === "LOADING" &&
      currentUsdCashFlowInputKeys.get(eventId) === state.inputKey,
  );
  const hasUsdCashFlowValueError = Object.entries(
    usdCashFlowValueStates,
  ).some(
    ([eventId, state]) =>
      state.status === "ERROR" &&
      currentUsdCashFlowInputKeys.get(eventId) === state.inputKey,
  );
  const currentCnyPerformance = calculateCurrentCnyPerformance({
    events: ledger,
    asOfDate: performanceAsOfDate,
    navCny: portfolioValuation.totalPortfolioValueCny,
    inKindContributionValuesCny: resolvedInKindContributionValues,
    usdCashFlowValuesCny: resolvedUsdCashFlowValues,
  });
  const securityQuoteDates = holdingsValuation.valuedPositions
    .map((position) => position.quote.marketTimestamp.slice(0, 10))
    .sort();
  const securityQuoteDateRange =
    securityQuoteDates.length === 0
      ? t("common.unavailable")
      : securityQuoteDates[0] === securityQuoteDates.at(-1)
        ? securityQuoteDates[0]
        : t("common.dateRange", { start: securityQuoteDates[0], end: securityQuoteDates.at(-1) ?? "" });
  const holdingsCoverageText =
    balances.positions.length === 0
      ? null
      : securityQuoteDates.length === 0
        ? t("positions.priced", {
            covered: holdingsValuation.coveredPositionCount,
            total: holdingsValuation.totalPositionCount,
          })
        : t("positions.pricedOn", {
            covered: holdingsValuation.coveredPositionCount,
            total: holdingsValuation.totalPositionCount,
            date: securityQuoteDateRange,
          });
  const holdingsQuoteResolutions = holdingsValuation.positions.flatMap((position) => {
    const state = positionQuoteStates[position.symbol];
    return state?.status === "RESOLVED" ? [state.resolution] : [];
  });
  const holdingsQuoteProviders = holdingsQuoteResolutions.reduce<string[]>((names, resolution) => {
    const name = tRef(providerNameRef(resolution.quote.provider));
    return names.includes(name) ? names : [...names, name];
  }, []);
  const holdingsQuoteStatuses = holdingsQuoteResolutions.reduce<string[]>((labels, resolution) => {
    const label = tRef(describeSecurityQuoteStatus(resolution));
    return labels.includes(label) ? labels : [...labels, label];
  }, []);
  const holdingsQuoteFooter =
    holdingsQuoteProviders.length === 0
      ? null
      : holdingsQuoteStatuses.length === 1
        ? `${holdingsQuoteStatuses[0]} · ${joinWithAnd(holdingsQuoteProviders)}`
        : t("positions.quoteSources", { providers: joinWithAnd(holdingsQuoteProviders) });
  const shownHistory = historyView.shown;
  const cumulativeReturnSigned = shownHistory
    ? signedPercent(shownHistory.result.cumulativeReturn)
    : null;
  const staleSecurityQuoteCount = Object.values(positionQuoteStates).filter(
    (state) =>
      state.status === "RESOLVED" &&
      state.resolution.status === "CACHE_STALE",
  ).length;
  const staleCashValuationCurrencies = valuationFxRequests
    .filter(({ key }) => {
      const resolution = valuationFxRates[key];
      const cashBalance = key === "USD_CNY" ? balances.usdCash : balances.hkdCash;

      return cashBalance !== 0 && resolution?.status === "CACHE_STALE";
    })
    .map(({ request }) => request.pair.baseCurrency);
  const usdCashHistory = calculateUsdCashHistory(ledger);
  const selectedLedgerEvent = ledger.find(
    (event) => event.id === selectedLedgerEventId,
  );
  const previewDepositAmount = Number(depositAmount);
  const isDepositPreviewComplete =
    Boolean(depositDate) &&
    Number.isFinite(previewDepositAmount) &&
    previewDepositAmount > 0;
  const projectedDepositBalances = isDepositPreviewComplete
    ? calculateBalances([
        ...ledger,
        depositCurrency === "USD"
          ? {
              id: "deposit-preview",
              occurredAt: depositDate,
              accountId: "personal-main",
              type: "USD_DEPOSIT",
              amountUsd: previewDepositAmount,
            }
          : {
              id: "deposit-preview",
              occurredAt: depositDate,
              accountId: "personal-main",
              type: "CNY_DEPOSIT",
              amountCny: previewDepositAmount,
            },
      ])
    : undefined;
  const canSaveDeposit = Boolean(
    projectedDepositBalances &&
      Number.isFinite(
        depositCurrency === "USD"
          ? projectedDepositBalances.usdCash
          : projectedDepositBalances.cnyCash,
      ),
  );
  const previewWithdrawalAmount = Number(withdrawalAmount);
  const isWithdrawalPreviewComplete =
    Boolean(withdrawalDate) &&
    Number.isFinite(previewWithdrawalAmount) &&
    previewWithdrawalAmount > 0;
  const projectedWithdrawalBalances = isWithdrawalPreviewComplete
    ? calculateBalances([
        ...ledger,
        withdrawalCurrency === "USD"
          ? {
              id: "withdrawal-preview",
              occurredAt: withdrawalDate,
              accountId: "personal-main",
              type: "USD_WITHDRAWAL",
              amountUsd: previewWithdrawalAmount,
            }
          : {
              id: "withdrawal-preview",
              occurredAt: withdrawalDate,
              accountId: "personal-main",
              type: "CNY_WITHDRAWAL",
              amountCny: previewWithdrawalAmount,
            },
      ])
    : undefined;
  const withdrawalCashBalance =
    withdrawalCurrency === "USD" ? balances.usdCash : balances.cnyCash;
  const withdrawalExceedsCash =
    isWithdrawalPreviewComplete &&
    previewWithdrawalAmount > withdrawalCashBalance;
  const canSaveWithdrawal = Boolean(
    projectedWithdrawalBalances &&
      Number.isFinite(
        withdrawalCurrency === "USD"
          ? projectedWithdrawalBalances.usdCash
          : projectedWithdrawalBalances.cnyCash,
      ) &&
      !withdrawalExceedsCash,
  );
  const previewFxAmountCny = Number(fxAmountCny);
  const previewFxAmountUsd = Number(fxAmountUsd);
  const isFxPreviewComplete =
    Boolean(fxDate) &&
    Number.isFinite(previewFxAmountCny) &&
    previewFxAmountCny > 0 &&
    Number.isFinite(previewFxAmountUsd) &&
    previewFxAmountUsd > 0;
  const previewFxEffectiveCnyPerUsd = isFxPreviewComplete
    ? previewFxAmountCny / previewFxAmountUsd
    : undefined;
  const projectedFxBalances = isFxPreviewComplete
    ? calculateBalances([
        ...ledger,
        {
          id: "fx-to-usd-preview",
          occurredAt: fxDate,
          accountId: "personal-main",
          type: "FX_TO_USD",
          amountCny: previewFxAmountCny,
          amountUsd: previewFxAmountUsd,
        },
      ])
    : undefined;
  const fxExceedsCnyCash =
    isFxPreviewComplete && previewFxAmountCny > balances.cnyCash;
  const canSaveFx = Boolean(
    projectedFxBalances &&
      Number.isFinite(projectedFxBalances.cnyCash) &&
      Number.isFinite(projectedFxBalances.usdCash) &&
      previewFxEffectiveCnyPerUsd !== undefined &&
      Number.isFinite(previewFxEffectiveCnyPerUsd) &&
      !fxExceedsCnyCash,
  );
  const previewDividendSymbol = dividendSymbol.trim().toUpperCase();
  const previewDividendGrossAmountUsd = Number(dividendGrossAmountUsd);
  const previewDividendWithholdingTaxUsd = Number(
    dividendWithholdingTaxUsd,
  );
  const previewDividendNetAmountUsd =
    previewDividendGrossAmountUsd - previewDividendWithholdingTaxUsd;
  const previewDividendReinvestmentPriceUsd = Number(
    dividendReinvestmentPriceUsd,
  );
  const isDividendReinvested = dividendPaymentMethod === "REINVEST";
  const isDividendPreviewComplete =
    Boolean(dividendDate && previewDividendSymbol) &&
    Number.isFinite(previewDividendGrossAmountUsd) &&
    previewDividendGrossAmountUsd > 0 &&
    Number.isFinite(previewDividendWithholdingTaxUsd) &&
    previewDividendWithholdingTaxUsd >= 0 &&
    previewDividendWithholdingTaxUsd <= previewDividendGrossAmountUsd &&
    (!isDividendReinvested ||
      (previewDividendNetAmountUsd > 0 &&
        Number.isFinite(previewDividendReinvestmentPriceUsd) &&
        previewDividendReinvestmentPriceUsd > 0));
  const previewDividendReinvestmentShares =
    isDividendPreviewComplete && isDividendReinvested
      ? previewDividendNetAmountUsd / previewDividendReinvestmentPriceUsd
      : undefined;
  const previewDividendEvents: LedgerEvent[] = isDividendPreviewComplete
    ? [
        {
          id: "dividend-preview",
          occurredAt: dividendDate,
          accountId: "personal-main",
          type: "DIVIDEND",
          symbol: previewDividendSymbol,
          grossAmountUsd: previewDividendGrossAmountUsd,
          withholdingTaxUsd: previewDividendWithholdingTaxUsd,
        },
        ...(previewDividendReinvestmentShares !== undefined
          ? [
              {
                id: "dividend-reinvestment-preview",
                occurredAt: dividendDate,
                accountId: "personal-main",
                type: "BUY" as const,
                symbol: previewDividendSymbol,
                quantity: previewDividendReinvestmentShares,
                priceUsd: previewDividendReinvestmentPriceUsd,
                feeUsd: 0,
              },
            ]
          : []),
      ]
    : [];
  const projectedDividendBalances = isDividendPreviewComplete
    ? calculateBalances([...ledger, ...previewDividendEvents])
    : undefined;
  const previewDividendPosition = balances.positions.find(
    (position) => position.symbol === previewDividendSymbol,
  );
  const projectedDividendPosition = projectedDividendBalances?.positions.find(
    (position) => position.symbol === previewDividendSymbol,
  );
  const canSaveDividend = Boolean(
    projectedDividendBalances &&
      Number.isFinite(projectedDividendBalances.usdCash) &&
      (previewDividendReinvestmentShares === undefined ||
        Number.isFinite(previewDividendReinvestmentShares)),
  );
  const previewInterestAmount = Number(interestAmount);
  const isInterestPreviewComplete =
    Boolean(interestDate) &&
    Number.isFinite(previewInterestAmount) &&
    previewInterestAmount > 0;
  const projectedInterestBalances = isInterestPreviewComplete
    ? calculateBalances([
        ...ledger,
        {
          id: "interest-preview",
          occurredAt: interestDate,
          accountId: "personal-main",
          type: "INTEREST",
          currency: interestCurrency,
          amount: previewInterestAmount,
        },
      ])
    : undefined;
  const currentInterestCash =
    interestCurrency === "CNY"
      ? balances.cnyCash
      : interestCurrency === "HKD"
        ? balances.hkdCash
        : balances.usdCash;
  const projectedInterestCash = projectedInterestBalances
    ? interestCurrency === "CNY"
      ? projectedInterestBalances.cnyCash
      : interestCurrency === "HKD"
        ? projectedInterestBalances.hkdCash
        : projectedInterestBalances.usdCash
    : undefined;
  const canSaveInterest =
    projectedInterestCash !== undefined &&
    Number.isFinite(projectedInterestCash);
  const previewExpenseAmountUsd = Number(expenseAmountUsd);
  const isExpensePreviewComplete =
    Boolean(expenseDate) &&
    Number.isFinite(previewExpenseAmountUsd) &&
    previewExpenseAmountUsd > 0;
  const projectedExpenseBalances = isExpensePreviewComplete
    ? calculateBalances([
        ...ledger,
        {
          id: "expense-preview",
          occurredAt: expenseDate,
          accountId: "personal-main",
          type: "FEE",
          amountUsd: previewExpenseAmountUsd,
          category: expenseCategory,
        },
      ])
    : undefined;
  const expenseExceedsUsdCash =
    isExpensePreviewComplete && previewExpenseAmountUsd > balances.usdCash;
  const canSaveExpense = Boolean(
    projectedExpenseBalances &&
      Number.isFinite(projectedExpenseBalances.usdCash) &&
      Number.isFinite(projectedExpenseBalances.totalFeesUsd) &&
      !expenseExceedsUsdCash,
  );
  const previewCashbackSymbol = cashbackSymbol.trim().toUpperCase();
  const previewCashbackQuantity = Number(cashbackQuantity);
  const previewCashbackPriceUsd = Number(cashbackPriceUsd);
  const isCashbackPreviewComplete =
    Boolean(cashbackDate && previewCashbackSymbol) &&
    Number.isFinite(previewCashbackQuantity) &&
    previewCashbackQuantity > 0 &&
    Number.isFinite(previewCashbackPriceUsd) &&
    previewCashbackPriceUsd > 0;
  const previewCashbackValueUsd = isCashbackPreviewComplete
    ? previewCashbackQuantity * previewCashbackPriceUsd
    : undefined;
  const projectedCashbackBalances = isCashbackPreviewComplete
    ? calculateBalances([
        ...ledger,
        {
          id: "cashback-shares-preview",
          occurredAt: cashbackDate,
          accountId: "personal-main",
          type: "IN_KIND_CONTRIBUTION",
          source: "CASHBACK_REWARD",
          symbol: previewCashbackSymbol,
          quantity: previewCashbackQuantity,
          priceUsd: previewCashbackPriceUsd,
          currency: "USD",
        },
      ])
    : undefined;
  const previewCashbackPosition = balances.positions.find(
    (position) => position.symbol === previewCashbackSymbol,
  );
  const projectedCashbackPosition = projectedCashbackBalances?.positions.find(
    (position) => position.symbol === previewCashbackSymbol,
  );
  const canSaveCashback = Boolean(
    projectedCashbackBalances &&
      previewCashbackValueUsd !== undefined &&
      Number.isFinite(previewCashbackValueUsd) &&
      projectedCashbackPosition &&
      Number.isFinite(projectedCashbackPosition.quantity) &&
      Number.isFinite(projectedCashbackPosition.costUsd),
  );
  const previewBuySymbol = buySymbol.trim().toUpperCase();
  const previewBuyQuantity = Number(buyQuantity);
  const previewBuyPriceUsd = Number(buyPriceUsd);
  const previewBuyFeeUsd = Number(buyFeeUsd);
  const isBuyPreviewComplete =
    Boolean(buyDate && previewBuySymbol) &&
    Number.isFinite(previewBuyQuantity) &&
    previewBuyQuantity > 0 &&
    Number.isFinite(previewBuyPriceUsd) &&
    previewBuyPriceUsd > 0 &&
    Number.isFinite(previewBuyFeeUsd) &&
    previewBuyFeeUsd >= 0;
  const previewBuyTradeCostUsd = isBuyPreviewComplete
    ? previewBuyQuantity * previewBuyPriceUsd + previewBuyFeeUsd
    : undefined;
  const previewBuyPosition = balances.positions.find(
    (position) => position.symbol === previewBuySymbol,
  );
  const previewBuyResultingQuantity =
    isBuyPreviewComplete && previewBuyPosition
      ? previewBuyPosition.quantity + previewBuyQuantity
      : isBuyPreviewComplete
        ? previewBuyQuantity
        : undefined;
  const previewBuyResultingCostUsd =
    isBuyPreviewComplete && previewBuyTradeCostUsd !== undefined
      ? (previewBuyPosition?.costUsd ?? 0) + previewBuyTradeCostUsd
      : undefined;
  const canSaveBuy =
    previewBuyTradeCostUsd !== undefined &&
    previewBuyTradeCostUsd <= balances.usdCash;
  const previewSellSymbol = sellSymbol.trim().toUpperCase();
  const previewSellQuantity = Number(sellQuantity);
  const previewSellPriceUsd = Number(sellPriceUsd);
  const previewSellFeeUsd = Number(sellFeeUsd);
  const isSellPreviewComplete =
    Boolean(sellDate && previewSellSymbol) &&
    Number.isFinite(previewSellQuantity) &&
    previewSellQuantity > 0 &&
    Number.isFinite(previewSellPriceUsd) &&
    previewSellPriceUsd > 0 &&
    Number.isFinite(previewSellFeeUsd) &&
    previewSellFeeUsd >= 0;
  const previewSellPosition = balances.positions.find(
    (position) => position.symbol === previewSellSymbol,
  );
  let projectedSellBalances: ReturnType<typeof calculateBalances> | undefined;
  let sellImpact: { proceedsUsd: number; realizedPnlUsd: number } | undefined;
  let sellPreviewError: MessageRef | undefined;

  if (isSellPreviewComplete) {
    if (
      !previewSellPosition ||
      previewSellQuantity > previewSellPosition.quantity
    ) {
      sellPreviewError = messageRef("status.sellExceedsPosition");
    } else {
      try {
        const sale: LedgerEvent = {
          id: "sell-preview",
          occurredAt: sellDate,
          accountId: "personal-main",
          type: "SELL",
          symbol: previewSellSymbol,
          quantity: previewSellQuantity,
          priceUsd: previewSellPriceUsd,
          feeUsd: previewSellFeeUsd,
        };
        // Same-day entries precede this new sale, just as they do on save.
        const precedingLedger = ledger.filter(
          (event) => event.occurredAt <= sellDate,
        );
        const beforeSale = calculateBalances(precedingLedger);
        const afterSale = calculateBalances([...precedingLedger, sale]);
        const projected = calculateBalances([...ledger, sale]);
        const proceedsUsd = afterSale.usdCash - beforeSale.usdCash;
        const realizedPnlUsd =
          afterSale.realizedPnlUsd - beforeSale.realizedPnlUsd;

        if (
          ![
            proceedsUsd,
            realizedPnlUsd,
            projected.usdCash,
            projected.realizedPnlUsd,
            projected.totalFeesUsd,
            ...projected.positions.flatMap((position) => [
              position.quantity,
              position.costUsd,
            ]),
          ].every(Number.isFinite)
        ) {
          sellPreviewError = messageRef("status.saleTooLarge");
        } else {
          sellImpact = { proceedsUsd, realizedPnlUsd };
          projectedSellBalances = projected;
        }
      } catch (error) {
        sellPreviewError = failureRef(error, "status.saleInvalidOrder");
      }
    }
  }

  const projectedSellPosition = projectedSellBalances?.positions.find(
    (position) => position.symbol === previewSellSymbol,
  );
  const canSaveSell = Boolean(projectedSellBalances && sellImpact);

  function commitAutoSplitPreferences(next: AutoSplitPreferences) {
    saveAutoSplitPreferences(next);
    autoSplitPreferencesRef.current = next;
    setAutoSplitPreferences(next);
  }

  const refreshHoldingsQuotes = useCallback(
    async (forceQuoteRefresh: boolean, forceSplitCheck = false) => {
      const requestId = holdingsQuoteRequestId.current + 1;
      holdingsQuoteRequestId.current = requestId;

      const yahoo = yahooBridgeUrl ? new YahooFinanceDailyProvider(yahooBridgeUrl) : undefined;
      const currentBalances = calculateBalances(ledger);
      const openPositionSymbols = new Set([
        ...currentBalances.positions.map((position) => position.symbol.toUpperCase()),
        // Underlyings of open options give intrinsic values and moneyness.
        ...currentBalances.optionPositions.map((option) => option.contract.underlying),
      ]);
      // Read the ref so a refresh click that just saved profiles is not stuck
      // with the callback's previous render. The state dependency still retriggers
      // this callback after background backfill.
      void securityProfileRegistry.profiles;
      const currentProfiles = securityProfileRegistryRef.current.profiles;
      const mappedOpenPositions = currentProfiles.filter(
        (profile) => openPositionSymbols.has(profile.positionSymbol),
      );

      const loadQuotes = async (quoteForce: boolean) => {
        if (holdingsQuoteRequestId.current !== requestId) return false;
        const loadingStates = Object.fromEntries(
          mappedOpenPositions.map((profile) => [profile.positionSymbol, { status: "LOADING" as const }]),
        );
        setPositionQuoteStates(loadingStates);
        const quoteService = new CachedSecurityQuoteService(
          holdingsMarketDataCache,
          yahoo
            ? new FallbackSecurityQuoteProvider(yahoo, new EastmoneyUsEodProvider())
            : new EastmoneyUsEodProvider(),
        );
        const results = await Promise.all(
          mappedOpenPositions.map(async (profile) => {
            try {
              const resolution = await quoteService.getSecurityQuote(
                { security: profile.security },
                { forceRefresh: quoteForce },
              );
              return { positionSymbol: profile.positionSymbol, state: { status: "RESOLVED" as const, resolution } };
            } catch (error) {
              return {
                positionSymbol: profile.positionSymbol,
                state: { status: "ERROR" as const, error: failureRef(error, "errors.securityQuote") },
              };
            }
          }),
        );
        if (holdingsQuoteRequestId.current !== requestId) return false;
        if (quoteForce) forceQuotesAfterSplit.current = false;
        setPositionQuoteStates(Object.fromEntries(results.map((result) => [result.positionSymbol, result.state])));
        return true;
      };

      if (!(await loadQuotes(forceQuoteRefresh || forceQuotesAfterSplit.current))) return;

      if (isPersonalLedger && autoSplitPreferencesRef.current.enabled && yahoo && !autoSplitLock.current) {
        autoSplitLock.current = true;
        try {
          const preferencesNow = autoSplitPreferencesRef.current;
          const held = new Set(currentBalances.positions.map((position) => position.symbol.toUpperCase()));
          const loadedCharts = new Map<string, { splits: { date: string; numerator: number; denominator: number; rawRatio: string }[]; closes: { date: string; closeUsd: number }[] }>();
          const earlySymbols: string[] = [];
          for (const profile of currentProfiles) {
            const symbol = profile.positionSymbol.trim().toUpperCase();
            if (!held.has(symbol)) continue;
            const peeked = yahoo.peekLoadedChart(profile.security);
            if (!peeked) continue;
            loadedCharts.set(symbol, peeked);
            const checked = preferencesNow.checkedAt[symbol];
            if (checked && consecutiveClosesSuggestSplit(peeked.closes, autoSplitCheckDate(new Date(checked)))) {
              earlySymbols.push(symbol);
            }
          }
          const outcome = await checkAutoSplits({
            ledger,
            profiles: currentProfiles,
            provider: yahoo,
            preferences: preferencesNow,
            now: new Date(),
            force: forceSplitCheck,
            loadedCharts,
            earlySymbols,
            accountId: "personal-main",
          });
          const preferences = outcome.preferences;
          if (outcome.applied.length > 0) {
            if (ledgerWriteInFlight.current) {
              for (const item of outcome.applied) delete preferences.checkedAt[item.event.symbol.trim().toUpperCase()];
            } else {
              ledgerWriteInFlight.current = true;
              try {
                const orderedEvents = await personalLedgerStore.write(outcome.ledger);
                setLedger(orderedEvents);
                forceQuotesAfterSplit.current = true;
                setAppliedSplits((current) => {
                  const ids = new Set(current.map((item) => item.event.id));
                  return [...current, ...outcome.applied.filter((item) => !ids.has(item.event.id))];
                });
              } catch (error) {
                for (const item of outcome.applied) delete preferences.checkedAt[item.event.symbol.trim().toUpperCase()];
                setMessage(failureRef(error, "autoSplit.applyFailed"));
              } finally {
                ledgerWriteInFlight.current = false;
              }
            }
          }
          saveAutoSplitPreferences(preferences);
          autoSplitPreferencesRef.current = preferences;
          setAutoSplitPreferences(preferences);
        } finally {
          autoSplitLock.current = false;
        }
      }

      if (forceQuotesAfterSplit.current) await loadQuotes(true);
    },
    [isPersonalLedger, ledger, securityProfileRegistry.profiles],
  );

  useEffect(() => {
    const refreshTimer = window.setTimeout(() => {
      void refreshHoldingsQuotes(false);
    }, 0);

    return () => window.clearTimeout(refreshTimer);
  }, [refreshHoldingsQuotes]);

  async function undoAppliedSplit(eventId: string) {
    const event = ledger.find((item) => item.id === eventId);
    if (!event || event.type !== "STOCK_SPLIT") return;
    try {
      const remaining = removeLedgerEvent(ledger, eventId);
      if (!await persistLedgerChanges(remaining)) return;
      commitAutoSplitPreferences(ignoreAutoSplit(autoSplitPreferencesRef.current, event.symbol, event.occurredAt));
      setAppliedSplits((current) => current.filter((item) => item.event.id !== eventId));
    } catch (error) {
      setMessage(failureRef(error, "autoSplit.undoFailed"));
    }
  }

  async function applyConfirmedSplit(item: SplitConfirmation) {
    if (item.newShares === undefined || item.oldShares === undefined) return;
    const event = buildAutoSplitEvent({
      symbol: item.symbol,
      occurredAt: item.date,
      newShares: item.newShares,
      oldShares: item.oldShares,
      accountId: "personal-main",
      checkedOn: autoSplitCheckDate(new Date()),
    });
    try {
      const next = addStockSplitEvent(ledger, event);
      forceQuotesAfterSplit.current = true;
      if (!await persistLedgerChanges(next)) return;
      const prior = calculateBalances(ledger.filter((entry) => entry.occurredAt < event.occurredAt));
      const position = prior.positions.find((entry) => entry.symbol.trim().toUpperCase() === item.symbol);
      const quantity = position?.quantity ?? 0;
      const afterQuantity = quantity * event.newShares / event.oldShares;
      setAppliedSplits((current) => current.some((entry) => entry.event.id === event.id) ? current : [...current, {
        event,
        before: {
          quantity, costUsd: position?.costUsd ?? 0, usdCash: prior.usdCash,
          totalFeesUsd: prior.totalFeesUsd, realizedPnlUsd: prior.realizedPnlUsd,
        },
        after: {
          quantity: afterQuantity, costUsd: position?.costUsd ?? 0, usdCash: prior.usdCash,
          totalFeesUsd: prior.totalFeesUsd, realizedPnlUsd: prior.realizedPnlUsd,
        },
        fractionalShares: Math.abs(afterQuantity - Math.round(afterQuantity)) > 1e-6,
      }]);
      const current = autoSplitPreferencesRef.current;
      commitAutoSplitPreferences({
        ...current,
        pendingConfirmations: current.pendingConfirmations.filter((row) => row.symbol !== item.symbol || row.date !== item.date),
      });
    } catch (error) {
      forceQuotesAfterSplit.current = false;
      setMessage(failureRef(error, "autoSplit.applyFailed"));
    }
  }

  function ignorePendingSplit(symbol: string, date: string) {
    commitAutoSplitPreferences(ignoreAutoSplit(autoSplitPreferencesRef.current, symbol, date));
  }

  function restoreIgnoredSplit(symbol: string, date: string) {
    commitAutoSplitPreferences(restoreAutoSplit(autoSplitPreferencesRef.current, symbol, date));
    void refreshHoldingsQuotes(false);
  }

  function setAutomaticSplitsEnabled(enabled: boolean) {
    commitAutoSplitPreferences(setAutoSplitEnabled(autoSplitPreferencesRef.current, enabled));
    if (enabled) void refreshHoldingsQuotes(false);
  }

  function commitSecurityProfileRegistry(
    registry: typeof securityProfileRegistry,
  ) {
    securityProfileRegistryRef.current = registry;
    setSecurityProfileRegistry(registry);
  }

  function resetProfileLookup() {
    profileLookupRequestId.current += 1;
    setProfileLookupStatus("idle");
    setProfileLookupName(undefined);
  }

  function resetSecurityProfileForm() {
    setProfilePositionSymbol("");
    setProfileProviderSymbol("");
    setProfileExchange("");
    setProfileAssetType("STOCK");
    resetProfileLookup();
  }

  function applyLookupResult(result: YahooSecurityLookupResult) {
    if (result.status === "mapped") {
      setProfileExchange(result.mapping.security.exchange);
      setProfileAssetType(result.mapping.security.assetType);
      setProfileLookupName(result.mapping.name);
      setProfileLookupStatus("filled");
      return;
    }
    setProfileLookupName(undefined);
    setProfileLookupStatus(
      result.status === "unsupported"
        ? "unsupported"
        : result.reason === "NO_BRIDGE"
          ? "unavailable"
          : "failed",
    );
  }

  async function lookupProfileForm(symbol = profileProviderSymbol) {
    const requestId = profileLookupRequestId.current + 1;
    profileLookupRequestId.current = requestId;
    const trimmed = symbol.trim();
    if (!trimmed) {
      setProfileLookupStatus("idle");
      setProfileLookupName(undefined);
      return;
    }
    if (!yahooBridgeUrl) {
      setProfileLookupStatus("unavailable");
      setProfileLookupName(undefined);
      return;
    }
    setProfileLookupStatus("lookingUp");
    setProfileLookupName(undefined);
    const result = await lookupYahooSecurity(trimmed, yahooBridgeUrl);
    if (profileLookupRequestId.current !== requestId) return;
    applyLookupResult(result);
  }

  function selectProfilePosition(positionSymbol: string) {
    setProfilePositionSymbol(positionSymbol);

    const existingProfile = securityProfiles.find(
      (profile) => profile.positionSymbol === positionSymbol,
    );

    const providerSymbol = existingProfile?.security.symbol ?? positionSymbol;
    setProfileProviderSymbol(providerSymbol);
    setProfileExchange(existingProfile?.security.exchange ?? "");
    setProfileAssetType(existingProfile?.security.assetType ?? "STOCK");
    resetProfileLookup();
    if (!existingProfile && providerSymbol) {
      void lookupProfileForm(providerSymbol);
    }
  }

  function markAutoProfileSymbolsAttempted(symbols: readonly string[]) {
    for (const symbol of symbols) {
      const normalized = symbol.trim().toUpperCase();
      if (normalized) attemptedAutoProfileSymbols.current.add(normalized);
    }
  }

  async function saveLookedUpUnmappedProfiles(symbols: readonly string[]): Promise<number> {
    if (!yahooBridgeUrl) return 0;
    const registry = securityProfileRegistryRef.current;
    if (registry.status === "INVALID") return 0;

    const additions = await lookupUnmappedSecurityProfiles(
      symbols,
      registry.profiles,
      (symbol) => lookupYahooSecurity(symbol, yahooBridgeUrl),
    );
    if (additions.length === 0) return 0;

    const latest = securityProfileRegistryRef.current;
    if (latest.status === "INVALID") return 0;
    const nextProfiles = mergeLookedUpProfiles(latest.profiles, additions);
    const addedCount = nextProfiles.length - latest.profiles.length;
    if (addedCount === 0) return 0;

    try {
      const savedProfiles = saveSecurityProfiles(nextProfiles);
      commitSecurityProfileRegistry({ status: "LOADED", profiles: savedProfiles });
      return addedCount;
    } catch {
      return 0;
    }
  }

  function autoSaveUnmappedProfiles(symbols: readonly string[]): Promise<number> {
    const run = autoSaveUnmappedProfilesQueue.current.then(
      () => saveLookedUpUnmappedProfiles(symbols),
      () => saveLookedUpUnmappedProfiles(symbols),
    );
    autoSaveUnmappedProfilesQueue.current = run.then(() => undefined, () => undefined);
    return run;
  }

  useEffect(() => {
    autoSaveUnmappedProfilesRef.current = autoSaveUnmappedProfiles;
  });

  async function refreshClosingPrices() {
    try {
      await autoSaveUnmappedProfiles(historicalPositionSymbolsFromLedger(ledger));
    } catch {
      // Lookup and save failures stay silent so quote refresh can continue.
    }
    await refreshHoldingsQuotes(true);
  }

  useEffect(() => {
    if (!yahooBridgeUrl || ledgerLoadState.status !== "READY") return;
    if (securityProfileRegistryRef.current.status === "INVALID") return;

    const pending = unattemptedUnmappedSymbols(
      historicalPositionSymbolsFromLedger(ledger),
      securityProfileRegistryRef.current.profiles,
      attemptedAutoProfileSymbols.current,
    );
    if (pending.length === 0) return;

    markAutoProfileSymbolsAttempted(pending);
    void autoSaveUnmappedProfilesRef.current(pending);
  }, [ledger, ledgerLoadState.status]);

  function saveSecurityProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const positionSymbol = profilePositionSymbol.trim().toUpperCase();
    const providerSymbol = profileProviderSymbol.trim().toUpperCase();
    const exchange = profileExchange.trim().toUpperCase();
    const positionExists = historicalPositionSymbols.includes(positionSymbol);

    if (!positionExists || !providerSymbol || !exchange) {
      setMessage(
        messageRef("status.profileIncomplete"),
      );
      return;
    }

    const profile: PositionSecurityMapping = {
      positionSymbol,
      security: {
        symbol: providerSymbol,
        exchange,
        currency: "USD",
        assetType: profileAssetType,
      },
    };
    const nextProfiles = [
      ...securityProfiles.filter(
        (item) => item.positionSymbol !== positionSymbol,
      ),
      profile,
    ];

    try {
      const savedProfiles = saveSecurityProfiles(nextProfiles);
      commitSecurityProfileRegistry({ status: "LOADED", profiles: savedProfiles });
      resetProfileLookup();
      setMessage(messageRef("status.profileSaved", { symbol: positionSymbol }));
    } catch (error) {
      setMessage(failureRef(error, "status.profileSaveFailedUnknown", "status.profileSaveFailed"));
    }
  }

  async function persistLedgerChanges(events: LedgerEvent[]): Promise<boolean> {
    if (ledgerWriteInFlight.current) {
      setMessage(messageRef("status.waitForSave"));
      return false;
    }
    ledgerWriteInFlight.current = true;
    try {
      const orderedEvents = await personalLedgerStore.write(events);
      setLedger(orderedEvents);
      return true;
    } catch (error) {
      setMessage(failureRef(error, "status.transactionSaveFailedUnknown", "status.transactionSaveFailed"));
      return false;
    } finally {
      ledgerWriteInFlight.current = false;
    }
  }

  async function startEmptyPersonalLedger() {
    setMessage(messageRef("status.initializing"));
    try {
      const emptyLedger = await personalLedgerStore.write([]);
      window.localStorage.setItem(LEDGER_MIGRATION_MARKER_KEY, "true");
      clearSecurityProfiles();
      commitSecurityProfileRegistry({ status: "EMPTY", profiles: [] });
      resetSecurityProfileForm();
      setEditingEventId(null);
      setSelectedLedgerEventId(null);
      setLedger(emptyLedger);
      setIsPersonalLedger(true);
      setMessage(messageRef("status.initialized"));
    } catch (error) {
      setMessage(failureRef(error, "status.initFailed"));
    }
  }

  async function addCnyDeposit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const amount = Number(depositAmount);

    if (!canSaveDeposit) {
      setMessage(messageRef("status.invalidCashAmount"));
      return;
    }

    const deposit: LedgerEvent = depositCurrency === "USD"
      ? {
          id: createLedgerEventId("deposit"),
          occurredAt: depositDate,
          accountId: "personal-main",
          type: "USD_DEPOSIT",
          amountUsd: amount,
          note: depositNote.trim() || undefined,
        }
      : {
          id: createLedgerEventId("deposit"),
          occurredAt: depositDate,
          accountId: "personal-main",
          type: "CNY_DEPOSIT",
          amountCny: amount,
          note: depositNote.trim() || undefined,
        };

    if (!await persistLedgerChanges([...ledger, deposit])) {
      return;
    }
    setDepositAmount("");
    setDepositNote("");
    setMessage(messageRef("status.depositSaved"));
  }

  async function addCnyWithdrawal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!isWithdrawalPreviewComplete) {
      setMessage(messageRef("status.invalidCashAmount"));
      return;
    }

    if (!canSaveWithdrawal) {
      setMessage(messageRef("status.withdrawalExceedsCash", { currency: withdrawalCurrency }));
      return;
    }

    const amount = Number(withdrawalAmount);
    const withdrawal: LedgerEvent = withdrawalCurrency === "USD"
      ? {
          id: createLedgerEventId("withdrawal"),
          occurredAt: withdrawalDate,
          accountId: "personal-main",
          type: "USD_WITHDRAWAL",
          amountUsd: amount,
          note: withdrawalNote.trim() || undefined,
        }
      : {
          id: createLedgerEventId("withdrawal"),
          occurredAt: withdrawalDate,
          accountId: "personal-main",
          type: "CNY_WITHDRAWAL",
          amountCny: amount,
          note: withdrawalNote.trim() || undefined,
        };

    if (!await persistLedgerChanges([...ledger, withdrawal])) {
      return;
    }
    setWithdrawalAmount("");
    setWithdrawalNote("");
    setMessage(messageRef("status.withdrawalSaved"));
  }

  async function addFxToUsd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const amountCny = Number(fxAmountCny);
    const amountUsd = Number(fxAmountUsd);

    if (!isFxPreviewComplete) {
      setMessage(messageRef("status.invalidConversion"));
      return;
    }

    if (fxExceedsCnyCash) {
      setMessage(messageRef("status.conversionExceedsCash"));
      return;
    }

    if (!canSaveFx) {
      setMessage(messageRef("status.conversionTooLarge"));
      return;
    }

    const fxConversion: LedgerEvent = {
      id: createLedgerEventId("fx-usd"),
      occurredAt: fxDate,
      accountId: "personal-main",
      type: "FX_TO_USD",
      amountCny,
      amountUsd,
      note: fxNote.trim() || undefined,
    };

    if (!await persistLedgerChanges([...ledger, fxConversion])) {
      return;
    }
    setFxAmountCny("");
    setFxAmountUsd("");
    setFxNote("");
    setMessage(messageRef("status.conversionSaved"));
  }

  async function addBuy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const symbol = buySymbol.trim().toUpperCase();
    const quantity = Number(buyQuantity);
    const priceUsd = Number(buyPriceUsd);
    const feeUsd = Number(buyFeeUsd);

    if (
      !buyDate ||
      !symbol ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !Number.isFinite(priceUsd) ||
      priceUsd <= 0 ||
      !Number.isFinite(feeUsd) ||
      feeUsd < 0
    ) {
      setMessage(
        messageRef("status.invalidTrade"),
      );
      return;
    }

    const tradeCost = quantity * priceUsd + feeUsd;

    if (tradeCost > balances.usdCash) {
      setMessage(messageRef("status.tradeExceedsCash"));
      return;
    }

    const buy: LedgerEvent = {
      id: createLedgerEventId("buy"),
      occurredAt: buyDate,
      accountId: "personal-main",
      type: "BUY",
      symbol,
      quantity,
      priceUsd,
      feeUsd,
      note: buyNote.trim() || undefined,
    };

    if (!await persistLedgerChanges([...ledger, buy])) {
      return;
    }
    setBuySymbol("");
    setBuyQuantity("");
    setBuyPriceUsd("");
    setBuyFeeUsd("0");
    setBuyNote("");
    setMessage(messageRef("status.buySaved"));
    markAutoProfileSymbolsAttempted([symbol]);
    void autoSaveUnmappedProfiles([symbol]).then((count) => {
      if (count > 0) {
        setMessage(messageRef("status.buySavedWithProfile", { symbol }));
      }
    });
  }

  async function addSell(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const symbol = sellSymbol.trim().toUpperCase();
    const quantity = Number(sellQuantity);
    const priceUsd = Number(sellPriceUsd);
    const feeUsd = Number(sellFeeUsd);

    if (
      !sellDate ||
      !symbol ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !Number.isFinite(priceUsd) ||
      priceUsd <= 0 ||
      !Number.isFinite(feeUsd) ||
      feeUsd < 0
    ) {
      setMessage(
        messageRef("status.invalidTrade"),
      );
      return;
    }

    const position = balances.positions.find(
      (currentPosition) => currentPosition.symbol === symbol,
    );

    if (!position || quantity > position.quantity) {
      setMessage(messageRef("status.sellExceedsPosition"));
      return;
    }

    if (!canSaveSell) {
      setMessage(sellPreviewError ?? messageRef("sell.incomplete"));
      return;
    }

    const sell: LedgerEvent = {
      id: createLedgerEventId("sell"),
      occurredAt: sellDate,
      accountId: "personal-main",
      type: "SELL",
      symbol,
      quantity,
      priceUsd,
      feeUsd,
      note: sellNote.trim() || undefined,
    };

    if (!await persistLedgerChanges([...ledger, sell])) {
      return;
    }
    setSellSymbol("");
    setSellQuantity("");
    setSellPriceUsd("");
    setSellFeeUsd("0");
    setSellNote("");
    setMessage(messageRef("status.sellSaved"));
  }

  async function addCashbackShares(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const symbol = cashbackSymbol.trim().toUpperCase();
    const quantity = Number(cashbackQuantity);
    const priceUsd = Number(cashbackPriceUsd);

    if (
      !cashbackDate ||
      !symbol ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !Number.isFinite(priceUsd) ||
      priceUsd <= 0
    ) {
      setMessage(
        messageRef("status.invalidCashback"),
      );
      return;
    }

    const contribution: LedgerEvent = {
      id: createLedgerEventId("cashback-shares"),
      occurredAt: cashbackDate,
      accountId: "personal-main",
      type: "IN_KIND_CONTRIBUTION",
      source: "CASHBACK_REWARD",
      symbol,
      quantity,
      priceUsd,
      currency: "USD",
      note: cashbackNote.trim() || undefined,
    };

    if (!await persistLedgerChanges([...ledger, contribution])) {
      return;
    }
    setCashbackSymbol("");
    setCashbackQuantity("");
    setCashbackPriceUsd("");
    setCashbackNote("");
    setMessage(
      messageRef("status.cashbackSaved"),
    );
    markAutoProfileSymbolsAttempted([symbol]);
    void autoSaveUnmappedProfiles([symbol]).then((count) => {
      if (count > 0) {
        setMessage(messageRef("status.cashbackSavedWithProfile", { symbol }));
      }
    });
  }

  async function addDividend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const symbol = dividendSymbol.trim().toUpperCase();
    const grossAmountUsd = Number(dividendGrossAmountUsd);
    const withholdingTaxUsd = Number(dividendWithholdingTaxUsd);
    const reinvestmentPriceUsd = Number(dividendReinvestmentPriceUsd);

    if (
      !dividendDate ||
      !symbol ||
      !Number.isFinite(grossAmountUsd) ||
      grossAmountUsd <= 0 ||
      !Number.isFinite(withholdingTaxUsd) ||
      withholdingTaxUsd < 0 ||
      withholdingTaxUsd > grossAmountUsd
    ) {
      setMessage(
        messageRef("status.invalidDividend"),
      );
      return;
    }

    const netDividendUsd = grossAmountUsd - withholdingTaxUsd;
    const isReinvested = dividendPaymentMethod === "REINVEST";
    const reinvestmentQuantity = netDividendUsd / reinvestmentPriceUsd;

    if (
      isReinvested &&
      (!Number.isFinite(reinvestmentPriceUsd) ||
        reinvestmentPriceUsd <= 0 ||
        netDividendUsd <= 0)
    ) {
      setMessage(
        messageRef("status.reinvestInvalid"),
      );
      return;
    }

    const dividend: LedgerEvent = {
      id: createLedgerEventId("dividend"),
      occurredAt: dividendDate,
      accountId: "personal-main",
      type: "DIVIDEND",
      symbol,
      grossAmountUsd,
      withholdingTaxUsd,
      note:
        dividendNote.trim() || undefined,
    };

    const reinvestment: LedgerEvent[] = isReinvested
      ? [
          {
            id: createLedgerEventId("dividend-reinvest"),
            occurredAt: dividendDate,
            accountId: "personal-main",
            type: "BUY",
            symbol,
            quantity: reinvestmentQuantity,
            priceUsd: reinvestmentPriceUsd,
            feeUsd: 0,
            // Stored ledger data, deliberately not translated (see docs/I18N.md).
            note: "Automatic dividend reinvestment",
          },
        ]
      : [];
    if (!await persistLedgerChanges([...ledger, dividend, ...reinvestment])) {
      return;
    }
    setDividendSymbol("");
    setDividendGrossAmountUsd("");
    setDividendWithholdingTaxUsd("0");
    setDividendReinvestmentPriceUsd("");
    setDividendNote("");
    setMessage(
      messageRef(isReinvested ? "status.dividendReinvestSaved" : "status.dividendSaved"),
    );
  }

  async function addInterest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const amount = Number(interestAmount);

    if (!interestDate || !Number.isFinite(amount) || amount <= 0) {
      setMessage(messageRef("status.invalidInterest"));
      return;
    }

    const interest: LedgerEvent = {
      id: createLedgerEventId("interest"),
      occurredAt: interestDate,
      accountId: "personal-main",
      type: "INTEREST",
      currency: interestCurrency,
      amount,
      note: interestNote.trim() || undefined,
    };

    if (!await persistLedgerChanges([...ledger, interest])) {
      return;
    }
    setInterestAmount("");
    setInterestNote("");
    setMessage(messageRef("status.interestSaved", { currency: interestCurrency }));
  }

  async function addUsdExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const amountUsd = Number(expenseAmountUsd);

    if (!expenseDate || !Number.isFinite(amountUsd) || amountUsd <= 0) {
      setMessage(messageRef("status.invalidUsdAmount"));
      return;
    }

    if (amountUsd > balances.usdCash) {
      setMessage(messageRef("status.expenseExceedsCash"));
      return;
    }

    const expense: LedgerEvent = {
      id: createLedgerEventId("fee"),
      occurredAt: expenseDate,
      accountId: "personal-main",
      type: "FEE",
      amountUsd,
      category: expenseCategory,
      note:
        expenseNote.trim() || undefined,
    };

    if (!await persistLedgerChanges([...ledger, expense])) {
      return;
    }
    setExpenseAmountUsd("");
    setExpenseNote("");
    setMessage(
      messageRef(expenseCategory === "ADR_FEE" ? "status.adrFeeSaved" : "status.otherExpenseSaved"),
    );
  }

  function exportLedgerBackup() {
    const securityProfileRegistry = loadSecurityProfileRegistry();

    if (securityProfileRegistry.status === "INVALID") {
      setMessage(
        messageRef("status.profilesInvalidForExport"),
      );
      return;
    }

    const backupJson = serializePortfolioBackup(
      ledger,
      securityProfileRegistry.profiles,
      optionMarks.marks,
    );
    const backupBlob = new Blob([backupJson], {
      type: "application/json",
    });
    const backupUrl = URL.createObjectURL(backupBlob);
    const downloadLink = document.createElement("a");

    downloadLink.href = backupUrl;
    downloadLink.download = `atlas-portfolio-backup-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    downloadLink.click();
    URL.revokeObjectURL(backupUrl);
    setMessage(messageRef("status.backupExported"));
  }

  async function importLedgerBackup(event: ChangeEvent<HTMLInputElement>) {
    const fileInput = event.currentTarget;
    const backupFile = fileInput.files?.[0];

    if (!backupFile) {
      return;
    }

    try {
      const importedBackup = parsePortfolioBackup(await backupFile.text());

      const importedLedger = await personalLedgerStore.write(importedBackup.ledger);
      if (importedBackup.optionMarks) {
        await optionMarks.replaceMarks(importedBackup.optionMarks);
      }
      window.localStorage.setItem(LEDGER_MIGRATION_MARKER_KEY, "true");
      if (importedBackup.securityProfiles.length > 0) {
        const importedProfiles = saveSecurityProfiles(
          importedBackup.securityProfiles,
        );
        commitSecurityProfileRegistry({
          status: "LOADED",
          profiles: importedProfiles,
        });
      } else {
        clearSecurityProfiles();
        commitSecurityProfileRegistry({ status: "EMPTY", profiles: [] });
      }
      resetSecurityProfileForm();
      setEditingEventId(null);
      setSelectedLedgerEventId(null);
      setLedger(importedLedger);
      setIsPersonalLedger(true);
      setLedgerLoadState({ status: "READY" });
      setMessage(
        messageRef("status.imported", {
          events: importedBackup.ledger.length,
          profiles: importedBackup.securityProfiles.length,
        }),
      );
      const importedSymbols = historicalPositionSymbolsFromLedger(importedBackup.ledger);
      markAutoProfileSymbolsAttempted(importedSymbols);
      void autoSaveUnmappedProfiles(importedSymbols).then((count) => {
        if (count > 0) {
          setMessage(messageRef("status.importedWithProfiles", {
            events: importedBackup.ledger.length,
            profiles: importedBackup.securityProfiles.length,
            count,
          }));
        }
      });
    } catch (error) {
      setMessage(failureRef(error, "status.importFailedUnknown", "status.importFailed"));
    } finally {
      fileInput.value = "";
    }
  }

  async function previewBatchImport(event: ChangeEvent<HTMLInputElement>) {
    const fileInput = event.currentTarget;
    const file = fileInput.files?.[0];
    if (!file) return;

    setPendingLedgerMerge(null);
    setLedgerMergeError(null);
    try {
      if (!isPersonalLedger || ledgerLoadState.status !== "READY") {
        setLedgerMergeError(messageRef("status.mergeNeedsLedger"));
        return;
      }
      const isCsv = file.name.toLowerCase().endsWith(".csv");
      const backup = isCsv
        ? { ledger: parseLedgerCsv(await file.text()), securityProfiles: [] }
        : parsePortfolioBackup(await file.text());
      const preview = previewLedgerMerge(ledger, backup.ledger);
      setPendingLedgerMerge({
        fileName: file.name,
        incoming: backup.ledger,
        preview,
        sourceLedger: ledger,
        ignoredProfileCount: backup.securityProfiles.length,
      });
    } catch (error) {
      setLedgerMergeError(failureRef(error, "status.mergePreviewFailed"));
    } finally {
      fileInput.value = "";
    }
  }

  async function confirmBatchImport() {
    if (!pendingLedgerMerge) return;
    if (pendingLedgerMerge.sourceLedger !== ledger) {
      setPendingLedgerMerge(null);
      setLedgerMergeError(messageRef("status.mergeStale"));
      return;
    }
    const merged = previewLedgerMerge(ledger, pendingLedgerMerge.incoming);
    if (merged.added.length === 0) return;
    if (!await persistLedgerChanges(merged.ledger)) return;
    setPendingLedgerMerge(null);
    setLedgerMergeError(null);
    setMessage(messageRef("status.merged", { added: merged.added.length, skipped: merged.skippedCount }));
    const mergedSymbols = historicalPositionSymbolsFromLedger(merged.added);
    markAutoProfileSymbolsAttempted(mergedSymbols);
    void autoSaveUnmappedProfiles(mergedSymbols).then((count) => {
      if (count > 0) {
        setMessage(messageRef("status.mergedWithProfiles", {
          added: merged.added.length,
          skipped: merged.skippedCount,
          count,
        }));
      }
    });
  }

  function openTransactionEntry() {
    setIsMoreNavigationOpen(false);
    document.getElementById("transactions")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
    document.getElementById("transaction-type")?.focus({ preventScroll: true });
  }

  async function saveEditedLedgerEvent(replacement: LedgerEvent): Promise<boolean> {
    try {
      const updatedLedger = replaceLedgerEvent(ledger, replacement);
      if (!await persistLedgerChanges(updatedLedger)) return false;
      setEditingEventId(null);
      setMessage(messageRef("status.editSaved"));
      return true;
    } catch (error) {
      setMessage(
        failureRef(error, "status.editFailed"),
      );
      return false;
    }
  }

  async function deleteSelectedLedgerEvent() {
    if (!selectedLedgerEvent) {
      return;
    }

    const confirmed = window.confirm(
      t("status.confirmDelete", {
        event: describeEvent(selectedLedgerEvent),
        date: selectedLedgerEvent.occurredAt,
      }),
    );

    if (!confirmed) {
      return;
    }

    try {
      const remainingLedger = removeLedgerEvent(
        ledger,
        selectedLedgerEvent.id,
      );

      if (!await persistLedgerChanges(remainingLedger)) {
        return;
      }
      setSelectedLedgerEventId(null);
      setMessage(messageRef("status.deleted"));
    } catch (error) {
      setMessage(failureRef(error, "status.deleteFailedUnknown", "status.deleteFailed"));
    }
  }

  const activeSection = useActiveSection(ledgerLoadState.status === "READY");

  if (import.meta.env.DEV && window.location.hash === "#preview-auto-splits") {
    return <AutoSplitFixtureScreen />;
  }

  if (ledgerLoadState.status !== "READY") {
    return (
      <main className="app-shell ledger-load-screen">
        <LanguageToggle className="language-toggle-corner" />
        <h1>{t("app.name")}</h1>
        {ledgerLoadState.status === "LOADING" ? (
          <p role="status">{t("app.loadingLedger")}</p>
        ) : (
          <section role="alert">
            <h2>{t("recovery.title")}</h2>
            <p>{tRef(ledgerLoadState.message)}</p>
            <p>{t("recovery.notReplaced")}</p>
            <label>
              {t("recovery.restoreBackup")}
              <input type="file" accept="application/json,.json" onChange={importLedgerBackup} />
            </label>
            {message && <p>{tRef(message)}</p>}
          </section>
        )}
      </main>
    );
  }

  return (
    <main className="app-shell">
      <aside className="desktop-sidebar" aria-label={t("nav.primary")}>
        <a className="sidebar-brand" href="#dashboard">
          <svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="9" fill="var(--accent)" />
            <path d="M6 24 15 7h2l9 17h-5L16 14l-5 10Z" fill="var(--on-accent)" />
            <circle cx="16" cy="22" r="2" fill="var(--on-accent)" />
          </svg>
          {t("app.name")}
        </a>
        <button
          className="global-add-transaction"
          type="button"
          onClick={openTransactionEntry}
        >
          {t("nav.addTransaction")}
        </button>
        <nav>
          <NavLinks
            activeId={activeSection}
            ids={[
              "dashboard",
              "portfolio",
              "transactions",
              "cash",
              "performance",
              "market-data",
              "settings",
            ]}
          />
        </nav>
        <LanguageToggle className="language-toggle-sidebar" />
      </aside>

      <div className="app-content">
        <header id="dashboard" className="dashboard-header page-section">
          <h1>{t("nav.dashboard")}</h1>
          <p>
            {t(isPersonalLedger ? "dashboard.personalLedger" : "dashboard.demoLedger")}
          </p>
        </header>
        <AutoSplitNotices
          applied={appliedSplits}
          confirmations={autoSplitPreferences.pendingConfirmations}
          optionNotices={autoSplitPreferences.pendingNotices}
          onUndo={(eventId) => void undoAppliedSplit(eventId)}
          onApply={(item) => void applyConfirmedSplit(item)}
          onIgnore={ignorePendingSplit}
          onDismissApplied={() => setAppliedSplits([])}
          busy={false}
        />

      <section
        id="portfolio"
        className="portfolio-valuation-panel page-section"
        aria-labelledby="portfolio-valuation"
        data-testid="portfolio-valuation"
      >
        {portfolioValuation.unavailableReasons.length > 0 && (
          <p className="portfolio-valuation-warning" role="status">
            {t("valuation.incomplete", {
              reasons: portfolioValuation.unavailableReasons
                .map((reason) => t(portfolioValuationReasonKey(reason)))
                .join(t("common.reasonSeparator")),
            })}
          </p>
        )}
        {(staleSecurityQuoteCount > 0 ||
          staleCashValuationCurrencies.length > 0) && (
          <p className="portfolio-valuation-warning" role="status">
            {t("valuation.stale", {
              items: joinWithAnd([
                ...(staleSecurityQuoteCount > 0
                  ? [t("valuation.staleQuotes", { count: staleSecurityQuoteCount })]
                  : []),
                ...(staleCashValuationCurrencies.length > 0
                  ? [t("valuation.staleFx", { currencies: joinWithAnd(staleCashValuationCurrencies) })]
                  : []),
              ]),
            })}
          </p>
        )}
        {staleCashValuationCurrencies.length > 0 && (
          <p className="cash-valuation-warning" role="status">
            {t("cashValuation.stale", { currencies: joinWithAnd(staleCashValuationCurrencies) })}
          </p>
        )}

        <div className="hero-card">
          <h2 id="portfolio-valuation" className="metric-label">{t("valuation.heading")}</h2>
          <p className="hero-metric">
            {portfolioValuation.totalPortfolioValueCny === undefined
              ? t("common.unavailable")
              : cny.format(portfolioValuation.totalPortfolioValueCny)}
          </p>
        </div>

        <dl className="mini-cards">
          <div>
            <dt>{t("valuation.totalCash")}</dt>
            <dd>
              {portfolioValuation.totalCashValueCny === undefined
                ? t("common.unavailable")
                : cny.format(portfolioValuation.totalCashValueCny)}
            </dd>
            <small>{t("valuation.totalCashHint")}</small>
          </div>
          <div>
            <dt>{t("valuation.securities")}</dt>
            <dd>
              {portfolioValuation.totalSecuritiesMarketValueUsd === undefined
                ? t("valuation.covered", { amount: usd.format(portfolioValuation.coveredSecuritiesMarketValueUsd) })
                : usd.format(
                    portfolioValuation.totalSecuritiesMarketValueUsd,
                  )}
            </dd>
          </div>
          <div>
            <dt>{t("valuation.securitiesCny")}</dt>
            <dd>
              {portfolioValuation.totalSecuritiesMarketValueCny !== undefined
                ? cny.format(portfolioValuation.totalSecuritiesMarketValueCny)
                : portfolioValuation.coveredSecuritiesMarketValueCny !==
                    undefined
                  ? t("valuation.covered", { amount: cny.format(portfolioValuation.coveredSecuritiesMarketValueCny) })
                  : t("common.unavailable")}
            </dd>
            <small>
              {valuationFxRates.USD_CNY
                ? t("valuation.usdCnyRate", { rate: fxRateNumber.format(valuationFxRates.USD_CNY.rate.rate) })
                : t("valuation.usdCnyUnavailable")}
            </small>
          </div>
          <OptionsValueTile valuation={optionsValuation} portfolioValuation={portfolioValuation} />
        </dl>

        <div className="holdings-block">
        <div className="holdings-valuation-heading">
          <div>
            <h2>{t("positions.heading")}</h2>
            {holdingsCoverageText && <p className="holdings-coverage">{holdingsCoverageText}</p>}
          </div>
          <button
            type="button"
            className="icon-text-button"
            onClick={() => void refreshClosingPrices()}
            disabled={Object.values(positionQuoteStates).some(
              (state) => state.status === "LOADING",
            )}
          >
            {t("positions.refresh")}
          </button>
        </div>

        {balances.positions.length === 0 ? (
          <p>{t("positions.none")}</p>
        ) : (
          <>
            <HoldingsList
              positions={holdingsValuation.positions}
              ledger={ledger}
              quoteStates={positionQuoteStates}
              formatUsd={(value) => usd.format(value)}
              etfHoldingsEndpoint={etfHoldingsEndpoint}
            />
            {holdingsQuoteFooter && <p className="holdings-quote-footer">{holdingsQuoteFooter}</p>}
            <p className="holdings-logo-credit">
              <a href="https://elbstream.com" target="_blank" rel="noopener noreferrer">
                {t("positions.logoAttribution")}
              </a>
            </p>
          </>
        )}
        </div>
        <details className="disclosure">
          <summary>{t("disclosure.source")}</summary>
          <p>{t("positions.intro")}</p>
          <h3>{t("positions.sourceHeading")}</h3>
          <p>
            {t("positions.source", {
              source: t(yahooBridgeUrl ? "positions.sourceYahoo" : "positions.sourceEastmoney"),
            })}
          </p>
          <p>{t("positions.splitsHint")}</p>
        </details>
        <details className="disclosure">
          <summary>{t("disclosure.valuation")}</summary>
          <p>{t("valuation.intro")}</p>
          <p>{t("valuation.totalHint")}</p>
          <dl className="portfolio-valuation-grid">
            <div>
              <dt>{t("valuation.closeDate")}</dt>
              <dd>{securityQuoteDateRange}</dd>
              <small>{t("valuation.closeDateHint")}</small>
            </div>
            <div>
              <dt>{t("valuation.fxDate")}</dt>
              <dd>
                {valuationFxRates.USD_CNY?.rate.marketTimestamp.slice(0, 10) ??
                  t("common.unavailable")}
              </dd>
              <small>
                {valuationFxRates.USD_CNY
                  ? tRef(describeFxStatus(valuationFxRates.USD_CNY))
                  : t("valuation.inputMissing")}
              </small>
            </div>
          </dl>
          {holdingsValuation.valuedPositions.length > 0 && (
            <>
              <h3>{t("positions.lastQuote")}</h3>
              <ul className="holdings-quote-notes">
                {holdingsValuation.valuedPositions.map((position) => (
                  <li key={position.symbol}>
                    {position.symbol}
                    {" · "}
                    {usd.format(position.quote.price)}
                    {" · "}
                    {position.quote.marketTimestamp.slice(0, 10)}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="cash-valuation-panel">
            <h3 id="cash-valuation">{t("cashValuation.heading")}</h3>
            <p>{t("cashValuation.intro")}</p>
            <dl className="cash-valuation-grid">
              <div>
                <dt>{t("common.cnyCash")}</dt>
                <dd>{cny.format(cashValuation.cnyCashValueCny)}</dd>
                <small>{t("cashValuation.cnyHint")}</small>
              </div>
              <div>
                <dt>{t("cashValuation.usdInCny")}</dt>
                <dd>
                  {cashValuation.usdCashValueCny === undefined
                    ? t("common.unavailable")
                    : cny.format(cashValuation.usdCashValueCny)}
                </dd>
                <small>
                  {cashValuation.usdCashValueCny === undefined
                    ? t("valuation.usdCnyUnavailable")
                    : t("cashValuation.usdAtRate", { amount: usd.format(balances.usdCash) })}
                </small>
              </div>
              <div>
                <dt>{t("cashValuation.hkdInCny")}</dt>
                <dd>
                  {cashValuation.hkdCashValueCny === undefined
                    ? t("common.unavailable")
                    : cny.format(cashValuation.hkdCashValueCny)}
                </dd>
                <small>
                  {cashValuation.hkdCashValueCny === undefined
                    ? t("cashValuation.hkdUnavailable")
                    : t("cashValuation.hkdAtRate", { amount: hkd.format(balances.hkdCash) })}
                </small>
              </div>
              <div className="cash-valuation-total">
                <dt>{t("valuation.totalCash")}</dt>
                <dd>
                  {cashValuation.totalCashValueCny === undefined
                    ? t("common.unavailable")
                    : cny.format(cashValuation.totalCashValueCny)}
                </dd>
                <small>
                  {cashValuation.unavailableCurrencies.length > 0
                    ? t("cashValuation.missingRate", { currencies: joinWithAnd(cashValuation.unavailableCurrencies) })
                    : t("cashValuation.cashOnly")}
                </small>
              </div>
            </dl>
          </div>
        </details>
      </section>

      <OptionPositionsPanel
        valuation={optionsValuation}
        valuationDate={currentLocalDate()}
        marks={optionMarks.marks}
        marksError={optionMarks.error}
        onSaveMark={optionMarks.saveMark}
        onDeleteMark={optionMarks.deleteMark}
      />

        <section
          id="transactions"
          className="transaction-workspace page-section"
        >
          <div className="page-section-heading">
            <p className="section-eyebrow">{t("nav.transactions")}</p>
            <h2>{t("nav.addTransaction")}</h2>
            <p className="form-footnote">
              {t("form.intro")}
            </p>
          </div>

          {isPersonalLedger && (
            <div className="transaction-entry-flow">
              <label
                className="transaction-type-selector"
                htmlFor="transaction-type"
              >
                <span>{t("form.step1")}</span>
                <select
                  id="transaction-type"
                  value={selectedTransactionType}
                  onChange={(event) =>
                    setSelectedTransactionType(
                      event.target.value as TransactionEntryType | "",
                    )
                  }
                >
                  <option value="">{t("form.chooseType")}</option>
                  {transactionEntryOptions.map((option) => (
                    <option key={option.type} value={option.type}>
                      {t("form.typeOption", { label: t(option.labelKey) })}
                    </option>
                  ))}
                </select>
              </label>

              {selectedTransactionType === "OPTION_TRADE" && (
                <OptionTradeForm
                  ledger={ledger}
                  initialDate={currentLocalDate()}
                  onSave={(event) => persistLedgerChanges([...ledger, event])}
                />
              )}

              {selectedTransactionType === "OPTION_SETTLEMENT" && (
                <OptionSettlementForm
                  ledger={ledger}
                  onSave={(event) => persistLedgerChanges([...ledger, event])}
                />
              )}

              {selectedTransactionType === "BUY" && (
                <form className="unified-transaction-form" onSubmit={addBuy}>
                  <div className="transaction-flow-heading">
                    <span>{t("form.step2")}</span>
                    <h3>{t("buy.heading")}</h3>
                  </div>

                  <fieldset>
                    <legend>{t("form.basicInfo")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.date")}
                        <input
                          type="date"
                          value={buyDate}
                          onChange={(event) => setBuyDate(event.target.value)}
                          required
                        />
                      </label>
                      <label>
                        {t("common.account")}
                        <input value="personal-main" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("form.instrument")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.symbol")}
                        <input
                          type="text"
                          value={buySymbol}
                          onChange={(event) => setBuySymbol(event.target.value)}
                          placeholder={t("form.example", { value: "VOO" })}
                          required
                        />
                      </label>
                      <label>
                        {t("form.currency")}
                        <input value="USD" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("form.execution")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.quantity")}
                        <input
                          type="number"
                          min="0.000001"
                          step="any"
                          value={buyQuantity}
                          onChange={(event) => setBuyQuantity(event.target.value)}
                          placeholder={t("form.example", { value: "2" })}
                          required
                        />
                      </label>
                      <label>
                        {t("form.priceUsd")}
                        <input
                          type="number"
                          min="0.000001"
                          step="0.000001"
                          value={buyPriceUsd}
                          onChange={(event) => setBuyPriceUsd(event.target.value)}
                          placeholder={t("form.example", { value: "500" })}
                          required
                        />
                      </label>
                    </div>
                  </fieldset>

                  <details className="transaction-advanced">
                    <summary>{t("form.costsAndNotes")}</summary>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.feeUsd")}
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={buyFeeUsd}
                          onChange={(event) => setBuyFeeUsd(event.target.value)}
                          placeholder={t("form.example", { value: "1.23" })}
                          required
                        />
                      </label>
                      <label>
                        {t("form.noteOptional")}
                        <textarea
                          value={buyNote}
                          onChange={(event) => setBuyNote(event.target.value)}
                          placeholder={t("buy.notePlaceholder")}
                        />
                      </label>
                    </div>
                  </details>

                  <section
                    className="transaction-impact-preview"
                    aria-labelledby="buy-impact-preview"
                    data-testid="buy-impact-preview"
                  >
                    <div className="transaction-flow-heading">
                      <span>{t("form.step3")}</span>
                      <h3 id="buy-impact-preview">{t("form.ledgerImpact")}</h3>
                    </div>
                    {isBuyPreviewComplete &&
                    previewBuyTradeCostUsd !== undefined &&
                    previewBuyResultingQuantity !== undefined &&
                    previewBuyResultingCostUsd !== undefined ? (
                      <dl>
                        <div>
                          <dt>{t("common.usdCash")}</dt>
                          <dd>
                            {usd.format(balances.usdCash)} →{" "}
                            {usd.format(
                              balances.usdCash - previewBuyTradeCostUsd,
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("form.position")}</dt>
                          <dd>
                            {t("form.resulting", {
                              change: `+${fmt.shares(previewBuyQuantity)} ${previewBuySymbol}`,
                              result: fmt.shares(previewBuyResultingQuantity),
                            })}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("common.costBasis")}</dt>
                          <dd>
                            {t("form.resulting", {
                              change: `+${usd.format(previewBuyTradeCostUsd)}`,
                              result: usd.format(previewBuyResultingCostUsd),
                            })}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("form.fees")}</dt>
                          <dd>+{usd.format(previewBuyFeeUsd)}</dd>
                        </div>
                        <div>
                          <dt>{t("common.realizedPnl")}</dt>
                          <dd>{t("form.unchanged")}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p>{t("buy.incomplete")}</p>
                    )}
                    {previewBuyTradeCostUsd !== undefined && !canSaveBuy && (
                      <p className="transaction-impact-warning" role="alert">
                        {t("buy.exceedsCash")}
                      </p>
                    )}
                  </section>

                  <button type="submit" disabled={!canSaveBuy}>
                    {t("buy.save")}
                  </button>
                </form>
              )}

              {selectedTransactionType === "SELL" && (
                <form className="unified-transaction-form" onSubmit={addSell}>
                  <div className="transaction-flow-heading">
                    <span>{t("form.step2")}</span>
                    <h3>{t("sell.heading")}</h3>
                  </div>

                  <fieldset>
                    <legend>{t("form.basicInfo")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.date")}
                        <input
                          type="date"
                          value={sellDate}
                          onChange={(event) => setSellDate(event.target.value)}
                          required
                        />
                      </label>
                      <label>
                        {t("common.account")}
                        <input value="personal-main" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("form.instrument")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.symbol")}
                        <input
                          type="text"
                          list="open-position-symbols"
                          value={sellSymbol}
                          onChange={(event) => setSellSymbol(event.target.value)}
                          placeholder={t("form.example", { value: "VOO" })}
                          required
                        />
                        <datalist id="open-position-symbols">
                          {balances.positions.map((position) => (
                            <option
                              key={position.symbol}
                              value={position.symbol}
                            />
                          ))}
                        </datalist>
                      </label>
                      <label>
                        {t("form.currency")}
                        <input value="USD" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("form.execution")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.quantity")}
                        <input
                          type="number"
                          min="0.000001"
                          step="any"
                          value={sellQuantity}
                          onChange={(event) =>
                            setSellQuantity(event.target.value)
                          }
                          placeholder={t("form.example", { value: "1" })}
                          required
                        />
                      </label>
                      <label>
                        {t("form.priceUsd")}
                        <input
                          type="number"
                          min="0.000001"
                          step="0.000001"
                          value={sellPriceUsd}
                          onChange={(event) =>
                            setSellPriceUsd(event.target.value)
                          }
                          placeholder={t("form.example", { value: "550" })}
                          required
                        />
                      </label>
                    </div>
                  </fieldset>

                  <details className="transaction-advanced">
                    <summary>{t("form.costsAndNotes")}</summary>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.feeUsd")}
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={sellFeeUsd}
                          onChange={(event) => setSellFeeUsd(event.target.value)}
                          placeholder={t("form.example", { value: "1.23" })}
                          required
                        />
                      </label>
                      <label>
                        {t("form.noteOptional")}
                        <textarea
                          value={sellNote}
                          onChange={(event) => setSellNote(event.target.value)}
                          placeholder={t("buy.notePlaceholder")}
                        />
                      </label>
                    </div>
                  </details>

                  <section
                    className="transaction-impact-preview"
                    aria-labelledby="sell-impact-preview"
                    data-testid="sell-impact-preview"
                  >
                    <div className="transaction-flow-heading">
                      <span>{t("form.step3")}</span>
                      <h3 id="sell-impact-preview">{t("form.ledgerImpact")}</h3>
                    </div>
                    {projectedSellBalances && sellImpact ? (
                      <dl>
                        <div>
                          <dt>{t("sell.netProceeds")}</dt>
                          <dd>{usd.format(sellImpact.proceedsUsd)}</dd>
                        </div>
                        <div>
                          <dt>{t("sell.realizedPnl")}</dt>
                          <dd>{usd.format(sellImpact.realizedPnlUsd)}</dd>
                        </div>
                        <div>
                          <dt>{t("sell.addedFees")}</dt>
                          <dd>{usd.format(previewSellFeeUsd)}</dd>
                        </div>
                        <div>
                          <dt>{t("common.usdCash")}</dt>
                          <dd>
                            {usd.format(balances.usdCash)} →{" "}
                            {usd.format(projectedSellBalances.usdCash)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("form.position")}</dt>
                          <dd>
                            {fmt.shares(previewSellPosition?.quantity ?? 0)} →{" "}
                            {fmt.shares(projectedSellPosition?.quantity ?? 0)}{" "}
                            {previewSellSymbol}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("common.costBasis")}</dt>
                          <dd>
                            {usd.format(previewSellPosition?.costUsd ?? 0)} →{" "}
                            {usd.format(projectedSellPosition?.costUsd ?? 0)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("sell.totalRealizedPnl")}</dt>
                          <dd>
                            {usd.format(balances.realizedPnlUsd)} →{" "}
                            {usd.format(projectedSellBalances.realizedPnlUsd)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("common.totalFees")}</dt>
                          <dd>
                            {usd.format(balances.totalFeesUsd)} →{" "}
                            {usd.format(projectedSellBalances.totalFeesUsd)}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <p>{t("sell.incomplete")}</p>
                    )}
                    {projectedSellBalances && (
                      <p>
                        {t("sell.hint")}
                      </p>
                    )}
                    {sellPreviewError && (
                      <p className="transaction-impact-warning" role="alert">
                        {tRef(sellPreviewError)}
                      </p>
                    )}
                  </section>

                  <button type="submit" disabled={!canSaveSell}>
                    {t("sell.save")}
                  </button>
                </form>
              )}

              {selectedTransactionType === "CNY_DEPOSIT" && (
                <form
                  className="unified-transaction-form"
                  onSubmit={addCnyDeposit}
                >
                  <div className="transaction-flow-heading">
                    <span>{t("form.step2")}</span>
                    <h3>{t("deposit.heading")}</h3>
                  </div>

                  <fieldset>
                    <legend>{t("form.basicInfo")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.date")}
                        <input
                          type="date"
                          value={depositDate}
                          onChange={(event) =>
                            setDepositDate(event.target.value)
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("common.account")}
                        <input value="personal-main" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("form.cashFlow")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.currency")}
                        <select
                          value={depositCurrency}
                          onChange={(event) =>
                            setDepositCurrency(event.target.value as CashFlowCurrency)
                          }
                        >
                          <option value="CNY">CNY</option>
                          <option value="USD">USD</option>
                        </select>
                      </label>
                      <label>
                        {t("deposit.amount", { currency: depositCurrency })}
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={depositAmount}
                          onChange={(event) =>
                            setDepositAmount(event.target.value)
                          }
                          placeholder={t("form.example", { value: "1000" })}
                          required
                        />
                      </label>
                    </div>
                  </fieldset>

                  <details className="transaction-advanced">
                    <summary>{t("form.notes")}</summary>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.noteOptional")}
                        <textarea
                          value={depositNote}
                          onChange={(event) =>
                            setDepositNote(event.target.value)
                          }
                          placeholder={t("deposit.notePlaceholder")}
                        />
                      </label>
                    </div>
                  </details>

                  <section
                    className="transaction-impact-preview"
                    aria-labelledby="deposit-impact-preview"
                    data-testid="deposit-impact-preview"
                  >
                    <div className="transaction-flow-heading">
                      <span>{t("form.step3")}</span>
                      <h3 id="deposit-impact-preview">{t("form.ledgerImpact")}</h3>
                    </div>
                    {projectedDepositBalances ? (
                      <dl>
                        <div>
                          <dt>{t(depositCurrency === "USD" ? "eventType.USD_DEPOSIT" : "eventType.CNY_DEPOSIT")}</dt>
                          <dd>+{currencyFormatters[depositCurrency].format(previewDepositAmount)}</dd>
                        </div>
                        <div>
                          <dt>{t(depositCurrency === "USD" ? "common.usdCash" : "common.cnyCash")}</dt>
                          <dd>
                            {currencyFormatters[depositCurrency].format(
                              depositCurrency === "USD" ? balances.usdCash : balances.cnyCash,
                            )} →{" "}
                            {currencyFormatters[depositCurrency].format(
                              depositCurrency === "USD"
                                ? projectedDepositBalances.usdCash
                                : projectedDepositBalances.cnyCash,
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("form.otherBalances")}</dt>
                          <dd>{t("form.unchanged")}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p>{t("deposit.incomplete")}</p>
                    )}
                  </section>

                  <button type="submit" disabled={!canSaveDeposit}>
                    {t("deposit.save")}
                  </button>
                </form>
              )}

              {selectedTransactionType === "CNY_WITHDRAWAL" && (
                <form
                  className="unified-transaction-form"
                  onSubmit={addCnyWithdrawal}
                >
                  <div className="transaction-flow-heading">
                    <span>{t("form.step2")}</span>
                    <h3>{t("withdrawal.heading")}</h3>
                  </div>

                  <fieldset>
                    <legend>{t("form.basicInfo")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.date")}
                        <input
                          type="date"
                          value={withdrawalDate}
                          onChange={(event) =>
                            setWithdrawalDate(event.target.value)
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("common.account")}
                        <input value="personal-main" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("form.cashFlow")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.currency")}
                        <select
                          value={withdrawalCurrency}
                          onChange={(event) =>
                            setWithdrawalCurrency(event.target.value as CashFlowCurrency)
                          }
                        >
                          <option value="CNY">CNY</option>
                          <option value="USD">USD</option>
                        </select>
                      </label>
                      <label>
                        {t("withdrawal.amount", { currency: withdrawalCurrency })}
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={withdrawalAmount}
                          onChange={(event) =>
                            setWithdrawalAmount(event.target.value)
                          }
                          placeholder={t("form.example", { value: "500" })}
                          required
                        />
                      </label>
                    </div>
                  </fieldset>

                  <details className="transaction-advanced">
                    <summary>{t("form.notes")}</summary>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.noteOptional")}
                        <textarea
                          value={withdrawalNote}
                          onChange={(event) =>
                            setWithdrawalNote(event.target.value)
                          }
                          placeholder={t("withdrawal.notePlaceholder")}
                        />
                      </label>
                    </div>
                  </details>

                  <section
                    className="transaction-impact-preview"
                    aria-labelledby="withdrawal-impact-preview"
                    data-testid="withdrawal-impact-preview"
                  >
                    <div className="transaction-flow-heading">
                      <span>{t("form.step3")}</span>
                      <h3 id="withdrawal-impact-preview">{t("form.ledgerImpact")}</h3>
                    </div>
                    {projectedWithdrawalBalances ? (
                      <dl>
                        <div>
                          <dt>{t(withdrawalCurrency === "USD" ? "eventType.USD_WITHDRAWAL" : "eventType.CNY_WITHDRAWAL")}</dt>
                          <dd>{currencyFormatters[withdrawalCurrency].format(-previewWithdrawalAmount)}</dd>
                        </div>
                        <div>
                          <dt>{t(withdrawalCurrency === "USD" ? "common.usdCash" : "common.cnyCash")}</dt>
                          <dd>
                            {currencyFormatters[withdrawalCurrency].format(
                              withdrawalCurrency === "USD" ? balances.usdCash : balances.cnyCash,
                            )} →{" "}
                            {currencyFormatters[withdrawalCurrency].format(
                              withdrawalCurrency === "USD"
                                ? projectedWithdrawalBalances.usdCash
                                : projectedWithdrawalBalances.cnyCash,
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("form.otherBalances")}</dt>
                          <dd>{t("form.unchanged")}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p>{t("withdrawal.incomplete")}</p>
                    )}
                    {withdrawalExceedsCash && (
                      <p className="transaction-impact-warning" role="alert">
                        {t("withdrawal.exceedsCash", { currency: withdrawalCurrency })}
                      </p>
                    )}
                  </section>

                  <button type="submit" disabled={!canSaveWithdrawal}>
                    {t("withdrawal.save")}
                  </button>
                </form>
              )}

              {selectedTransactionType === "FX_TO_USD" && (
                <form
                  className="unified-transaction-form"
                  onSubmit={addFxToUsd}
                >
                  <div className="transaction-flow-heading">
                    <span>{t("form.step2")}</span>
                    <h3>{t("conversion.heading")}</h3>
                  </div>

                  <fieldset>
                    <legend>{t("form.basicInfo")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.date")}
                        <input
                          type="date"
                          value={fxDate}
                          onChange={(event) => setFxDate(event.target.value)}
                          required
                        />
                      </label>
                      <label>
                        {t("common.account")}
                        <input value="personal-main" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("conversion.section")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("conversion.cnySpent")}
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={fxAmountCny}
                          onChange={(event) =>
                            setFxAmountCny(event.target.value)
                          }
                          placeholder={t("form.example", { value: "7200" })}
                          required
                        />
                      </label>
                      <label>
                        {t("conversion.usdReceived")}
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={fxAmountUsd}
                          onChange={(event) =>
                            setFxAmountUsd(event.target.value)
                          }
                          placeholder={t("form.example", { value: "1000" })}
                          required
                        />
                      </label>
                    </div>
                  </fieldset>

                  <details className="transaction-advanced">
                    <summary>{t("form.notes")}</summary>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.noteOptional")}
                        <textarea
                          value={fxNote}
                          onChange={(event) => setFxNote(event.target.value)}
                          placeholder={t("conversion.notePlaceholder")}
                        />
                      </label>
                    </div>
                  </details>

                  <section
                    className="transaction-impact-preview"
                    aria-labelledby="fx-impact-preview"
                    data-testid="fx-impact-preview"
                  >
                    <div className="transaction-flow-heading">
                      <span>{t("form.step3")}</span>
                      <h3 id="fx-impact-preview">{t("form.ledgerImpact")}</h3>
                    </div>
                    {projectedFxBalances &&
                    previewFxEffectiveCnyPerUsd !== undefined ? (
                      <dl>
                        <div>
                          <dt>{t("common.cnyCash")}</dt>
                          <dd>
                            {cny.format(balances.cnyCash)} →{" "}
                            {cny.format(projectedFxBalances.cnyCash)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("common.usdCash")}</dt>
                          <dd>
                            {usd.format(balances.usdCash)} →{" "}
                            {usd.format(projectedFxBalances.usdCash)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("conversion.effectiveRate")}</dt>
                          <dd>
                            {t("conversion.rateValue", {
                              rate: fxRateNumber.format(previewFxEffectiveCnyPerUsd),
                            })}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("form.otherBalances")}</dt>
                          <dd>{t("form.unchanged")}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p>
                        {t("conversion.incomplete")}
                      </p>
                    )}
                    {fxExceedsCnyCash && (
                      <p className="transaction-impact-warning" role="alert">
                        {t("conversion.exceedsCash")}
                      </p>
                    )}
                  </section>

                  <button type="submit" disabled={!canSaveFx}>
                    {t("conversion.save")}
                  </button>
                </form>
              )}

              {selectedTransactionType === "DIVIDEND" && (
                <form
                  className="unified-transaction-form"
                  onSubmit={addDividend}
                >
                  <div className="transaction-flow-heading">
                    <span>{t("form.step2")}</span>
                    <h3>{t("eventType.DIVIDEND")}</h3>
                  </div>

                  <fieldset>
                    <legend>{t("form.basicInfo")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.date")}
                        <input
                          type="date"
                          value={dividendDate}
                          onChange={(event) =>
                            setDividendDate(event.target.value)
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("common.account")}
                        <input value="personal-main" readOnly />
                      </label>
                      <label>
                        {t("common.symbol")}
                        <input
                          type="text"
                          value={dividendSymbol}
                          onChange={(event) =>
                            setDividendSymbol(event.target.value)
                          }
                          placeholder={t("form.example", { value: "VOO" })}
                          required
                        />
                      </label>
                      <label>
                        {t("form.currency")}
                        <input value="USD" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("dividend.paymentAndTax")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("dividend.grossUsd")}
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={dividendGrossAmountUsd}
                          onChange={(event) =>
                            setDividendGrossAmountUsd(event.target.value)
                          }
                          placeholder={t("form.example", { value: "6.20" })}
                          required
                        />
                      </label>
                      <label>
                        {t("dividend.withholdingUsd")}
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={dividendWithholdingTaxUsd}
                          onChange={(event) =>
                            setDividendWithholdingTaxUsd(event.target.value)
                          }
                          placeholder={t("form.example", { value: "0.62" })}
                          required
                        />
                      </label>
                      <label>
                        {t("dividend.method")}
                        <select
                          value={dividendPaymentMethod}
                          onChange={(event) =>
                            setDividendPaymentMethod(event.target.value)
                          }
                        >
                          <option value="CASH">{t("dividend.cash")}</option>
                          <option value="REINVEST">{t("dividend.reinvest")}</option>
                        </select>
                      </label>
                      {isDividendReinvested && (
                        <label>
                          {t("dividend.reinvestPrice")}
                          <input
                            type="number"
                            min="0.000001"
                            step="0.000001"
                            value={dividendReinvestmentPriceUsd}
                            onChange={(event) =>
                              setDividendReinvestmentPriceUsd(
                                event.target.value,
                              )
                            }
                            placeholder={t("form.example", { value: "500" })}
                            required
                          />
                        </label>
                      )}
                    </div>
                  </fieldset>

                  <details className="transaction-advanced">
                    <summary>{t("form.notes")}</summary>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.noteOptional")}
                        <textarea
                          value={dividendNote}
                          onChange={(event) =>
                            setDividendNote(event.target.value)
                          }
                          placeholder={t("dividend.notePlaceholder")}
                        />
                      </label>
                    </div>
                  </details>

                  <section
                    className="transaction-impact-preview"
                    aria-labelledby="dividend-impact-preview"
                    data-testid="dividend-impact-preview"
                  >
                    <div className="transaction-flow-heading">
                      <span>{t("form.step3")}</span>
                      <h3 id="dividend-impact-preview">{t("form.ledgerImpact")}</h3>
                    </div>
                    {projectedDividendBalances ? (
                      <dl>
                        <div>
                          <dt>{t("dividend.net")}</dt>
                          <dd>+{usd.format(previewDividendNetAmountUsd)}</dd>
                        </div>
                        <div>
                          <dt>{t("dividend.withholding")}</dt>
                          <dd>{usd.format(previewDividendWithholdingTaxUsd)}</dd>
                        </div>
                        <div>
                          <dt>{t("common.usdCash")}</dt>
                          <dd>
                            {usd.format(balances.usdCash)} →{" "}
                            {usd.format(projectedDividendBalances.usdCash)}
                          </dd>
                        </div>
                        {previewDividendReinvestmentShares !== undefined && (
                          <>
                            <div>
                              <dt>{t("dividend.reinvestedShares")}</dt>
                              <dd>
                                +{fmt.shares(previewDividendReinvestmentShares)}{" "}
                                {previewDividendSymbol}
                              </dd>
                            </div>
                            <div>
                              <dt>{t("form.position")}</dt>
                              <dd>
                                {fmt.shares(previewDividendPosition?.quantity ?? 0)} →{" "}
                                {fmt.shares(projectedDividendPosition?.quantity ?? 0)}{" "}
                                {previewDividendSymbol}
                              </dd>
                            </div>
                            <div>
                              <dt>{t("common.costBasis")}</dt>
                              <dd>
                                {usd.format(
                                  previewDividendPosition?.costUsd ?? 0,
                                )}{" "}
                                →{" "}
                                {usd.format(
                                  projectedDividendPosition?.costUsd ?? 0,
                                )}
                              </dd>
                            </div>
                          </>
                        )}
                      </dl>
                    ) : (
                      <p>
                        {t(isDividendReinvested ? "dividend.incompleteReinvest" : "dividend.incomplete")}
                      </p>
                    )}
                    {Number.isFinite(previewDividendGrossAmountUsd) &&
                      previewDividendGrossAmountUsd > 0 &&
                      Number.isFinite(previewDividendWithholdingTaxUsd) &&
                      previewDividendWithholdingTaxUsd >
                        previewDividendGrossAmountUsd && (
                        <p className="transaction-impact-warning" role="alert">
                          {t("dividend.withholdingExceedsGross")}
                        </p>
                      )}
                  </section>

                  <button type="submit" disabled={!canSaveDividend}>
                    {t("dividend.save")}
                  </button>
                </form>
              )}

              {selectedTransactionType === "INTEREST" && (
                <form
                  className="unified-transaction-form"
                  onSubmit={addInterest}
                >
                  <div className="transaction-flow-heading">
                    <span>{t("form.step2")}</span>
                    <h3>{t("interest.heading")}</h3>
                  </div>

                  <fieldset>
                    <legend>{t("form.basicInfo")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.date")}
                        <input
                          type="date"
                          value={interestDate}
                          onChange={(event) =>
                            setInterestDate(event.target.value)
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("common.account")}
                        <input value="personal-main" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("form.paymentDetails")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.currency")}
                        <select
                          value={interestCurrency}
                          onChange={(event) =>
                            setInterestCurrency(event.target.value as Currency)
                          }
                        >
                          <option value="USD">USD</option>
                          <option value="HKD">HKD</option>
                          <option value="CNY">CNY</option>
                        </select>
                      </label>
                      <label>
                        {t("interest.amount", { currency: interestCurrency })}
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={interestAmount}
                          onChange={(event) =>
                            setInterestAmount(event.target.value)
                          }
                          placeholder={t("form.example", { value: "12.34" })}
                          required
                        />
                      </label>
                    </div>
                  </fieldset>

                  <details className="transaction-advanced">
                    <summary>{t("form.notes")}</summary>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.noteOptional")}
                        <textarea
                          value={interestNote}
                          onChange={(event) =>
                            setInterestNote(event.target.value)
                          }
                          placeholder={t("interest.notePlaceholder")}
                        />
                      </label>
                    </div>
                  </details>

                  <section
                    className="transaction-impact-preview"
                    aria-labelledby="interest-impact-preview"
                    data-testid="interest-impact-preview"
                  >
                    <div className="transaction-flow-heading">
                      <span>{t("form.step3")}</span>
                      <h3 id="interest-impact-preview">{t("form.ledgerImpact")}</h3>
                    </div>
                    {projectedInterestCash !== undefined ? (
                      <dl>
                        <div>
                          <dt>{t("interest.received")}</dt>
                          <dd>
                            +{currencyFormatters[interestCurrency].format(
                              previewInterestAmount,
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("interest.currencyCash", { currency: interestCurrency })}</dt>
                          <dd>
                            {currencyFormatters[interestCurrency].format(
                              currentInterestCash,
                            )}{" "}
                            →{" "}
                            {currencyFormatters[interestCurrency].format(
                              projectedInterestCash,
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("form.otherBalances")}</dt>
                          <dd>{t("form.unchanged")}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p>
                        {t("interest.incomplete")}
                      </p>
                    )}
                  </section>

                  <button type="submit" disabled={!canSaveInterest}>
                    {t("interest.save")}
                  </button>
                </form>
              )}

              {selectedTransactionType === "FEE" && (
                <form
                  className="unified-transaction-form"
                  onSubmit={addUsdExpense}
                >
                  <div className="transaction-flow-heading">
                    <span>{t("form.step2")}</span>
                    <h3>{t("expense.heading")}</h3>
                  </div>
                  <p>
                    {t("expense.intro")}
                  </p>

                  <fieldset>
                    <legend>{t("form.basicInfo")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.date")}
                        <input
                          type="date"
                          value={expenseDate}
                          onChange={(event) =>
                            setExpenseDate(event.target.value)
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("common.account")}
                        <input value="personal-main" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("form.paymentDetails")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("expense.category")}
                        <select
                          value={expenseCategory}
                          onChange={(event) =>
                            setExpenseCategory(
                              event.target.value as ExpenseCategory,
                            )
                          }
                        >
                          <option value="ADR_FEE">{t("feeCategory.ADR_FEE")}</option>
                          <option value="OTHER">{t("feeCategory.OTHER")}</option>
                        </select>
                      </label>
                      <label>
                        {t("expense.amount")}
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={expenseAmountUsd}
                          onChange={(event) =>
                            setExpenseAmountUsd(event.target.value)
                          }
                          placeholder={t("form.example", { value: "2.50" })}
                          required
                        />
                      </label>
                    </div>
                  </fieldset>

                  <details className="transaction-advanced">
                    <summary>{t("form.notes")}</summary>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.noteOptional")}
                        <textarea
                          value={expenseNote}
                          onChange={(event) =>
                            setExpenseNote(event.target.value)
                          }
                          placeholder={t("expense.notePlaceholder")}
                        />
                      </label>
                    </div>
                  </details>

                  <section
                    className="transaction-impact-preview"
                    aria-labelledby="expense-impact-preview"
                    data-testid="expense-impact-preview"
                  >
                    <div className="transaction-flow-heading">
                      <span>{t("form.step3")}</span>
                      <h3 id="expense-impact-preview">{t("form.ledgerImpact")}</h3>
                    </div>
                    {projectedExpenseBalances ? (
                      <dl>
                        <div>
                          <dt>{t("expense.expense")}</dt>
                          <dd>-{usd.format(previewExpenseAmountUsd)}</dd>
                        </div>
                        <div>
                          <dt>{t("expense.categoryShort")}</dt>
                          <dd>
                            {expenseCategory === "ADR_FEE"
                              ? t("feeCategory.ADR_FEE")
                              : t("feeCategory.OTHER")}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("common.usdCash")}</dt>
                          <dd>
                            {usd.format(balances.usdCash)} →{" "}
                            {usd.format(projectedExpenseBalances.usdCash)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("form.accumulatedFees")}</dt>
                          <dd>
                            {usd.format(balances.totalFeesUsd)} →{" "}
                            {usd.format(projectedExpenseBalances.totalFeesUsd)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("form.otherBalances")}</dt>
                          <dd>{t("form.unchanged")}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p>
                        {t("expense.incomplete")}
                      </p>
                    )}
                    {expenseExceedsUsdCash && (
                      <p className="transaction-impact-warning" role="alert">
                        {t("expense.exceedsCash")}
                      </p>
                    )}
                  </section>

                  <button type="submit" disabled={!canSaveExpense}>
                    {t("expense.save")}
                  </button>
                </form>
              )}

              {selectedTransactionType === "IN_KIND_CONTRIBUTION" && (
                <form
                  className="unified-transaction-form"
                  onSubmit={addCashbackShares}
                >
                  <div className="transaction-flow-heading">
                    <span>{t("form.step2")}</span>
                    <h3>{t("eventType.IN_KIND_CONTRIBUTION")}</h3>
                  </div>
                  <p>
                    {t("cashback.intro")}
                  </p>

                  <fieldset>
                    <legend>{t("form.basicInfo")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.date")}
                        <input
                          type="date"
                          value={cashbackDate}
                          onChange={(event) =>
                            setCashbackDate(event.target.value)
                          }
                          required
                        />
                      </label>
                      <label>
                        {t("common.account")}
                        <input value="personal-main" readOnly />
                      </label>
                      <label>
                        {t("cashback.source")}
                        <input value="Payment cashback" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("form.instrument")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("common.symbol")}
                        <input
                          type="text"
                          value={cashbackSymbol}
                          onChange={(event) =>
                            setCashbackSymbol(event.target.value)
                          }
                          placeholder={t("form.example", { value: "VOO" })}
                          required
                        />
                      </label>
                      <label>
                        {t("form.currency")}
                        <input value="USD" readOnly />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>{t("cashback.acquisition")}</legend>
                    <div className="transaction-form-grid">
                      <label>
                        {t("cashback.sharesReceived")}
                        <input
                          type="number"
                          min="0.000001"
                          step="any"
                          value={cashbackQuantity}
                          onChange={(event) =>
                            setCashbackQuantity(event.target.value)
                          }
                          placeholder={t("form.example", { value: "0.125" })}
                          required
                        />
                      </label>
                      <label>
                        {t("cashback.price")}
                        <input
                          type="number"
                          min="0.000001"
                          step="0.000001"
                          value={cashbackPriceUsd}
                          onChange={(event) =>
                            setCashbackPriceUsd(event.target.value)
                          }
                          placeholder={t("form.example", { value: "500" })}
                          required
                        />
                      </label>
                    </div>
                  </fieldset>

                  <details className="transaction-advanced">
                    <summary>{t("form.notes")}</summary>
                    <div className="transaction-form-grid">
                      <label>
                        {t("form.noteOptional")}
                        <textarea
                          value={cashbackNote}
                          onChange={(event) =>
                            setCashbackNote(event.target.value)
                          }
                          placeholder={t("cashback.notePlaceholder")}
                        />
                      </label>
                    </div>
                  </details>

                  <section
                    className="transaction-impact-preview"
                    aria-labelledby="cashback-impact-preview"
                    data-testid="cashback-impact-preview"
                  >
                    <div className="transaction-flow-heading">
                      <span>{t("form.step3")}</span>
                      <h3 id="cashback-impact-preview">{t("form.ledgerImpact")}</h3>
                    </div>
                    {projectedCashbackBalances &&
                    projectedCashbackPosition &&
                    previewCashbackValueUsd !== undefined ? (
                      <dl>
                        <div>
                          <dt>{t("cashback.contributionValue")}</dt>
                          <dd>+{usd.format(previewCashbackValueUsd)}</dd>
                        </div>
                        <div>
                          <dt>{t("form.position")}</dt>
                          <dd>
                            {fmt.shares(previewCashbackPosition?.quantity ?? 0)} →{" "}
                            {fmt.shares(projectedCashbackPosition.quantity)}{" "}
                            {previewCashbackSymbol}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("common.costBasis")}</dt>
                          <dd>
                            {usd.format(
                              previewCashbackPosition?.costUsd ?? 0,
                            )}{" "}
                            → {usd.format(projectedCashbackPosition.costUsd)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("cashback.cashBalances")}</dt>
                          <dd>{t("form.unchanged")}</dd>
                        </div>
                        <div>
                          <dt>{t("common.realizedPnl")}</dt>
                          <dd>{t("form.unchanged")}</dd>
                        </div>
                        <div>
                          <dt>{t("form.accumulatedFees")}</dt>
                          <dd>{t("form.unchanged")}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p>
                        {t("cashback.incomplete")}
                      </p>
                    )}
                  </section>

                  <button type="submit" disabled={!canSaveCashback}>
                    {t("cashback.save")}
                  </button>
                </form>
              )}
              <details className="transaction-advanced">
                <summary>{t("autoSplit.advancedSummary")}</summary>
                <p className="form-footnote">{t("autoSplit.advancedHint")}</p>
                <StockSplitForm
                  ledger={ledger}
                  initialDate={currentLocalDate()}
                  onSave={async (event) => {
                    if (!await persistLedgerChanges(addStockSplitEvent(ledger, event))) return false;
                    setMessage(messageRef("status.splitSaved"));
                    return true;
                  }}
                />
              </details>
            </div>
          )}

      {!isPersonalLedger && (
        <section>
          <h2>{t("personal.heading")}</h2>
          <p>
            {t("personal.intro")}
          </p>
          <button type="button" onClick={startEmptyPersonalLedger}>
            {t("personal.start")}
          </button>
        </section>
      )}

      {message && <p>{tRef(message)}</p>}

        </section>

      <section className="ledger-section" aria-labelledby="ledger-heading">
        <h2 id="ledger-heading">
          {t(isPersonalLedger ? "ledger.personalHeading" : "ledger.demoHeading")}
        </h2>
        {ledger.length === 0 ? (
          <p>{t("ledger.empty")}</p>
        ) : (
          <LedgerEventList
            events={ledger}
            describe={(event) => tRef(describeEvent(event))}
            selectable={isPersonalLedger}
            selectedEventId={selectedLedgerEventId}
            onSelect={(eventId) => {
              setEditingEventId(null);
              setSelectedLedgerEventId(eventId);
            }}
          />
        )}

        {isPersonalLedger && selectedLedgerEvent && (
          <aside
            className="transaction-detail-panel"
            aria-labelledby="transaction-detail-heading"
          >
            <div className="transaction-detail-heading">
              <div>
                <p className="section-eyebrow">{t("ledger.detail")}</p>
                <h3 id="transaction-detail-heading">
                  {tRef(describeEvent(selectedLedgerEvent))}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingEventId(null);
                  setSelectedLedgerEventId(null);
                }}
              >
                {t("common.close")}
              </button>
            </div>
            <dl>
              <div>
                <dt>{t("common.date")}</dt>
                <dd>{selectedLedgerEvent.occurredAt}</dd>
              </div>
              <div>
                <dt>{t("common.type")}</dt>
                <dd>{t(`eventType.${selectedLedgerEvent.type}`)}</dd>
              </div>
              <div>
                <dt>{t("common.account")}</dt>
                <dd>{selectedLedgerEvent.accountId}</dd>
              </div>
              <div>
                <dt>{t("common.note")}</dt>
                <dd>{selectedLedgerEvent.note || "—"}</dd>
              </div>
            </dl>
            {editingEventId === selectedLedgerEvent.id ? (
              <TransactionEditor
                key={selectedLedgerEvent.id}
                event={selectedLedgerEvent}
                ledger={ledger}
                onSave={saveEditedLedgerEvent}
                onCancel={() => setEditingEventId(null)}
              />
            ) : (
              <>
                <p>{t("ledger.editHint")}</p>
                <div className="transaction-edit-actions">
                  <button
                    type="button"
                    onClick={() => setEditingEventId(selectedLedgerEvent.id)}
                  >
                    {t("ledger.edit")}
                  </button>
                  <button
                    className="danger-button"
                    type="button"
                    onClick={deleteSelectedLedgerEvent}
                  >
                    {t("ledger.delete")}
                  </button>
                </div>
              </>
            )}
          </aside>
        )}
      </section>

      <section id="cash" className="page-section">
        <p className="section-eyebrow">{t("nav.cash")}</p>
        <h2>{t("balances.heading")}</h2>
        <ul className="balance-cards">
          <li className={balances.cnyCash === 0 ? "balance-card is-zero" : "balance-card"}>
            <span className="metric-label">{t("common.cnyCash")}</span>
            <span className="balance-card-amount">{cny.format(balances.cnyCash)}</span>
          </li>
          <li className={balances.hkdCash === 0 ? "balance-card is-zero" : "balance-card"}>
            <span className="metric-label">{t("common.hkdCash")}</span>
            <span className="balance-card-amount">{hkd.format(balances.hkdCash)}</span>
          </li>
          <li className={balances.usdCash === 0 ? "balance-card is-zero" : "balance-card"}>
            <span className="metric-label">{t("common.usdCash")}</span>
            <span className="balance-card-amount">{usd.format(balances.usdCash)}</span>
          </li>
        </ul>
        <h3>{t("cashHistory.heading")}</h3>
        {usdCashHistory.length === 0 ? (
          <p>{t("cashHistory.empty")}</p>
        ) : (
          <UsdCashHistoryTable transactions={usdCashHistory} formatUsd={(value) => usd.format(value)} />
        )}
      </section>

      <section id="performance" className="page-section performance-panel">
        <div className="page-section-heading">
          <p className="section-eyebrow">{t("nav.performance")}</p>
          <h2>{t("performance.heading")}</h2>
        </div>

        <div className="hero-card">
          <p className="metric-label">{t("history.cumulative")} · {t("history.twrHeading")}</p>
          <p className={cumulativeReturnSigned ? `hero-metric ${signedClassName(cumulativeReturnSigned.tone)}` : "hero-metric"}>
            {cumulativeReturnSigned
              ? cumulativeReturnSigned.text
              : t("common.unavailable")}
          </p>
          {historyView.shown && cumulativeReturnSigned && (
            <p className="hero-caption">
              {tNodes("history.twrSummary", {
                return: <strong className={signedClassName(cumulativeReturnSigned.tone)}>{cumulativeReturnSigned.text}</strong>,
                start: historyView.shown.result.startDate,
                end: historyView.shown.result.endDate,
                count: historyView.shown.result.snapshotCount,
              })}
            </p>
          )}
        </div>

        {currentCnyPerformance.unavailableReasons.length > 0 && (
          <div className="performance-unavailable" role="status">
            <strong>{t("performance.someUnavailable")}</strong>
            <ul>
              {currentCnyPerformance.unavailableReasons.map((reason) => (
                <li key={reason}>
                  {reason === "IN_KIND_CONTRIBUTION_VALUE_UNAVAILABLE" &&
                  isInKindContributionValueLoading
                    ? t("performance.inKindLoading")
                    : reason === "IN_KIND_CONTRIBUTION_VALUE_UNAVAILABLE" &&
                        hasInKindContributionValueError
                      ? t("performance.inKindError")
                      : reason === "USD_CASH_FLOW_VALUE_UNAVAILABLE" &&
                          isUsdCashFlowValueLoading
                        ? t("performance.usdCashFlowLoading")
                        : reason === "USD_CASH_FLOW_VALUE_UNAVAILABLE" &&
                            hasUsdCashFlowValueError
                          ? t("performance.usdCashFlowError")
                          : t(performanceUnavailableReasonKey(reason))}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="performance-usd-twr">
          <h3>{t("history.heading")}</h3>
          <div className="performance-history-actions">
            <button
              type="button"
              onClick={recalculateHistory}
              disabled={!isPersonalLedger || ledger.length === 0}
            >
              {t("history.recalculate")}
            </button>
            {historyView.busy && (
              <span className="performance-history-progress" role="status">
                {historyView.progress
                  ? t("history.valuing", {
                      completed: historyView.progress.completed,
                      total: historyView.progress.total,
                    })
                  : t("history.calculating")}
                {historyView.progress && (
                  <progress
                    max={historyView.progress.total}
                    value={historyView.progress.completed}
                  />
                )}
              </span>
            )}
            {historyView.shown?.stale && (
              <span className="performance-stale-badge">
                {t(historyView.busy ? "history.staleUpdating" : "history.stale", {
                  date: historyView.shown.savedAt?.slice(0, 10) ?? "—",
                })}
              </span>
            )}
          </div>
          {!isPersonalLedger && (
            <p>{t("history.needsLedger")}</p>
          )}
          {historyView.shown && (() => {
            const { result } = historyView.shown;
            const coverage = result.coverage;
            return (
              <div className={historyView.shown.stale ? "performance-history-stale" : undefined}>
                {coverage.issueGroups.length > 0 && (
                  <div className="performance-partial" role="note">
                    <strong>
                      {t("history.partial", {
                        plotted: coverage.plottedDateCount,
                        requested: coverage.requestedDateCount,
                        start: result.startDate,
                        end: result.endDate,
                      })}
                    </strong>
                    <HistoryIssueList groups={coverage.issueGroups} />
                  </div>
                )}
                <h4>{t("history.navHeading")}</h4>
                <CnyNavChart
                  points={result.cnyPoints}
                  showContributions={coverage.startsAtFirstDate}
                />
                <h4>{t("history.twrHeading")}</h4>
                <UsdTwrChart
                  points={result.points}
                  benchmarks={result.benchmarks.flatMap((benchmark) =>
                    benchmark.status === "READY" && benchmark.series
                      ? [{ symbol: benchmark.symbol, series: benchmark.series }]
                      : [],
                  )}
                />
                <details className="disclosure">
                <summary>{t("disclosure.performance")}</summary>
                <p>{t("performance.intro")}</p>
                <p>{t("history.intro")}</p>
                <h4>{t("history.benchmarksHeading")}</h4>
                <p>{t("history.benchmarksIntro")}</p>
                <dl className="performance-benchmarks">
                  {result.benchmarks.map((benchmark) => (
                    <div key={benchmark.symbol}>
                      <dt>{benchmark.symbol}</dt>
                      {benchmark.status === "READY" ? (
                        <dd>
                          <strong className={signedClassName(signedPercent(benchmark.adjustedReturn).tone)}>
                            {signedPercent(benchmark.adjustedReturn).text}
                          </strong>
                          <span>
                            {t("history.benchmarkCloses", {
                              start: benchmark.startCloseDate,
                              end: benchmark.endCloseDate,
                            })}
                          </span>
                          <span>{benchmark.sourceRef ? tRef(benchmark.sourceRef) : benchmark.source}</span>
                        </dd>
                      ) : (
                        <dd>{t("history.benchmarkUnavailable", {
                          reason: benchmark.reasonRefs?.length
                            ? benchmark.reasonRefs.map(tRef).join(" ")
                            : benchmark.reason,
                        })}</dd>
                      )}
                    </div>
                  ))}
                </dl>
                <div className="performance-ledger-results">
                  <h3>{t("performance.supporting")}</h3>
                  <dl>
                    <div>
                      <dt>{t("common.realizedPnl")}</dt>
                      <dd>{usd.format(balances.realizedPnlUsd)}</dd>
                    </div>
                    <div>
                      <dt>{t("performance.feesAndExpenses")}</dt>
                      <dd>{usd.format(balances.totalFeesUsd)}</dd>
                    </div>
                  </dl>
                </div>
                </details>
              </div>
            );
          })()}
          {historyView.unavailable && (
            <div className="performance-unavailable" role="status">
              <strong>{t("history.twrUnavailable")}</strong>
              {historyView.unavailable.issueGroups.length > 0 ? (
                <HistoryIssueList groups={historyView.unavailable.issueGroups} />
              ) : (
                <ul>
                  {historyView.unavailable.reasons.slice(0, 3).map((reason, index) => (
                    <li key={`${index}:${reason.key}`}>{tRef(reason)}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <dl className="performance-summary-grid mini-cards">
          <div>
            <dt>{t("performance.nav")}</dt>
            <dd>
              {currentCnyPerformance.navCny === undefined
                ? t("common.unavailable")
                : cny.format(currentCnyPerformance.navCny)}
            </dd>
            <small>{t("performance.navHint")}</small>
          </div>
          <div>
            <dt>{t("performance.netContributions")}</dt>
            <dd>
              {currentCnyPerformance.cumulativeNetContributionsCny === undefined
                ? isInKindContributionValueLoading || isUsdCashFlowValueLoading
                  ? t("common.loading")
                  : t("common.unavailable")
                : cny.format(
                    currentCnyPerformance.cumulativeNetContributionsCny,
                  )}
            </dd>
            <small>
              {t("performance.contributionsBreakdown", {
                cash: currentCnyPerformance.unavailableReasons.includes("USD_CASH_FLOW_VALUE_UNAVAILABLE")
                  ? t("performance.pending")
                  : cny.format(currentCnyPerformance.cumulativeExternalCashContributionsCny),
                inKind:
                  currentCnyPerformance.cumulativeExternalInKindContributionsCny === undefined
                    ? t("performance.pending")
                    : cny.format(currentCnyPerformance.cumulativeExternalInKindContributionsCny),
                withdrawals: currentCnyPerformance.unavailableReasons.includes("USD_CASH_FLOW_VALUE_UNAVAILABLE")
                  ? t("performance.pending")
                  : cny.format(currentCnyPerformance.cumulativeExternalWithdrawalsCny),
              })}
            </small>
          </div>
          <div>
            <dt>{t("performance.totalPnl")}</dt>
            <dd>
              {currentCnyPerformance.totalPnlCny === undefined
                ? t("common.unavailable")
                : cny.format(currentCnyPerformance.totalPnlCny)}
            </dd>
            <small>{t("performance.totalPnlHint")}</small>
          </div>
          <div>
            <dt>{t("performance.xirr")}</dt>
            <dd className={currentCnyPerformance.xirrAnnualRate === undefined ? undefined : signedClassName(signedPercent(currentCnyPerformance.xirrAnnualRate).tone)}>
              {currentCnyPerformance.xirrAnnualRate === undefined
                ? t("common.unavailable")
                : signedPercent(currentCnyPerformance.xirrAnnualRate).text}
            </dd>
            <small>
              {t("performance.xirrHint", { date: currentCnyPerformance.asOfDate })}
            </small>
          </div>
        </dl>

        {!historyView.shown && (
          <details className="disclosure">
            <summary>{t("disclosure.performance")}</summary>
            <p>{t("performance.intro")}</p>
            <p>{t("history.intro")}</p>
            <div className="performance-ledger-results">
              <h3>{t("performance.supporting")}</h3>
              <dl>
                <div>
                  <dt>{t("common.realizedPnl")}</dt>
                  <dd>{usd.format(balances.realizedPnlUsd)}</dd>
                </div>
                <div>
                  <dt>{t("performance.feesAndExpenses")}</dt>
                  <dd>{usd.format(balances.totalFeesUsd)}</dd>
                </div>
              </dl>
            </div>
          </details>
        )}
      </section>

      <section
        id="market-data"
        className="valuation-fx-panel page-section"
        aria-labelledby="valuation-fx"
      >
        <div className="valuation-fx-heading">
          <h2 id="valuation-fx">{t("fx.heading")}</h2>
          <button
            type="button"
            className="icon-text-button"
            onClick={() => void refreshValuationFxRates(true)}
            disabled={isValuationFxLoading}
          >
            {t(isValuationFxLoading ? "fx.refreshing" : "fx.refresh")}
          </button>
        </div>
        <details className="disclosure">
          <summary>{t("disclosure.source")}</summary>
          <p>{t("fx.intro")}</p>
        </details>

        {isValuationFxLoading &&
          Object.keys(valuationFxRates).length === 0 && (
            <p role="status">{t("fx.loading")}</p>
          )}
        {valuationFxErrors.length > 0 && (
          <p className="valuation-fx-error" role="alert">
            {valuationFxErrors.map(tRef).join(" ")}
          </p>
        )}

        <div className="valuation-fx-grid">
          {valuationFxRequests.map((item) => {
            const resolution = valuationFxRates[item.key];

            return (
              <article
                className="valuation-fx-card"
                data-status={resolution?.status ?? "UNAVAILABLE"}
                key={item.key}
              >
                <h3>{item.label}</h3>
                {resolution ? (
                  <>
                    <p className="valuation-fx-rate">
                      1 {resolution.rate.pair.baseCurrency} ={" "}
                      {fxRateNumber.format(resolution.rate.rate)}{" "}
                      {resolution.rate.pair.quoteCurrency}
                    </p>
                    <dl>
                      <div>
                        <dt>{t("common.status")}</dt>
                        <dd>{tRef(describeFxStatus(resolution))}</dd>
                      </div>
                      <div>
                        <dt>{t("fx.observationDate")}</dt>
                        <dd>{resolution.rate.marketTimestamp.slice(0, 10)}</dd>
                      </div>
                      <div>
                        <dt>{t("fx.fetched")}</dt>
                        <dd>{fmt.dateTime(resolution.rate.fetchedAt)}</dd>
                      </div>
                      <div>
                        <dt>{t("fx.dataService")}</dt>
                        <dd>{tRef(providerNameRef(resolution.rate.provider))}</dd>
                      </div>
                    </dl>
                    <details>
                      <summary>{t("fx.sources")}</summary>
                      <p>{resolution.rate.sourceInstitution}</p>
                    </details>
                    {resolution.refreshError && (
                      <p className="valuation-fx-warning" role="status">
                        {t("fx.refreshIssue", { message: providerErrorRef(resolution.refreshError) })}
                      </p>
                    )}
                  </>
                ) : (
                  <p>{t("fx.rateUnavailable")}</p>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section id="settings" className="page-section settings-panel">
        <p className="section-eyebrow">{t("nav.settings")}</p>
        <h2>{t("nav.settings")}</h2>
        <div className="settings-group">
          <div className="settings-row">
            <span className="settings-row-label">{t("language.heading")}</span>
            <LanguageToggle className="language-toggle-settings" />
          </div>
        </div>
        <p className="settings-footnote">{t("language.description")}</p>
        <AutoSplitSettings
          enabled={autoSplitPreferences.enabled}
          yahooAvailable={Boolean(yahooBridgeUrl)}
          lastCheckedAt={autoSplitPreferences.lastCheckedAt}
          lastFailure={autoSplitPreferences.lastFailure}
          ignored={autoSplitPreferences.ignored}
          unmappedCount={autoSplitPreferences.unmappedSymbols.length}
          onEnabledChange={setAutomaticSplitsEnabled}
          onCheckNow={() => void refreshHoldingsQuotes(false, true)}
          onRestore={restoreIgnoredSplit}
          checkDisabled={!isPersonalLedger}
        />
        <div className="settings-group">
          <div className="settings-row">
            <button type="button" onClick={exportLedgerBackup}>
              {t("backup.export")}
            </button>
          </div>
          <div className="settings-row">
            <label>
              {t("backup.import")}{" "}
              <input
                type="file"
                accept="application/json,.json"
                onChange={importLedgerBackup}
              />
            </label>
          </div>
        </div>
        <p className="settings-footnote">{t("backup.intro")}</p>
        <details className="settings-group">
          <summary className="settings-row">{t("merge.heading")}</summary>
          <div className="settings-body">
        <p className="settings-footnote">
          {tNodes("merge.intro", {
            csvLink: (
              <a href="https://github.com/xue-bowen/atlas-portfolio/blob/main/docs/CSV_IMPORT.md" target="_blank" rel="noreferrer">
                {t("merge.csvLink")}
              </a>
            ),
          })}
        </p>
        <label>
          {t("merge.choose")}{" "}
          <input
            type="file"
            accept="application/json,.json,text/csv,.csv"
            disabled={!isPersonalLedger || ledgerLoadState.status !== "READY"}
            onChange={previewBatchImport}
          />
        </label>
        {ledgerMergeError && <p role="alert">{tRef(ledgerMergeError)}</p>}
        {pendingLedgerMerge && (
          <section aria-label={t("merge.preview")} className="transaction-impact-preview">
            <h4>{t("merge.preview")}</h4>
            <p>{pendingLedgerMerge.fileName}</p>
            <dl>
              <div><dt>{t("merge.newEvents")}</dt><dd>{pendingLedgerMerge.preview.added.length}</dd></div>
              <div><dt>{t("merge.skipped")}</dt><dd>{pendingLedgerMerge.preview.skippedCount}</dd></div>
              <div><dt>{t("merge.ledgerAfter")}</dt><dd>{t("merge.eventCount", { count: pendingLedgerMerge.preview.ledger.length })}</dd></div>
              <div><dt>{t("merge.cnyAfter")}</dt><dd>{cny.format(batchImportBalances!.cnyCash)}</dd></div>
              <div><dt>{t("merge.usdAfter")}</dt><dd>{usd.format(batchImportBalances!.usdCash)}</dd></div>
            </dl>
            {pendingLedgerMerge.ignoredProfileCount > 0 && (
              <p>{t("merge.ignoredProfiles", { count: pendingLedgerMerge.ignoredProfileCount })}</p>
            )}
            {pendingLedgerMerge.preview.added.length > 0 && (
              <ol>
                {pendingLedgerMerge.preview.added.slice(0, 10).map((event) => (
                  <li key={event.id}>{event.occurredAt} · {tRef(describeEvent(event))}</li>
                ))}
              </ol>
            )}
            {pendingLedgerMerge.preview.added.length > 10 && (
              <p>{t("merge.firstTen")}</p>
            )}
            <button type="button" disabled={pendingLedgerMerge.preview.added.length === 0} onClick={() => void confirmBatchImport()}>
              {t("merge.save")}
            </button>{" "}
            <button type="button" onClick={() => setPendingLedgerMerge(null)}>{t("merge.cancel")}</button>
          </section>
        )}
          </div>
        </details>

      {securityProfileRegistry.status === "INVALID" && (
        <p className="security-profile-warning" role="status">
          {t("profiles.invalid", { error: securityProfileRegistry.errorRef })}
        </p>
      )}
      {isPersonalLedger && (
        <details className="settings-group" id="security-profiles">
          <summary className="settings-row">{t("profiles.heading")}</summary>
          <div className="settings-body security-profile-panel">
          <p className="settings-footnote">
            {t("profiles.intro")}
          </p>

          {historicalPositionSymbols.length === 0 ? (
            <p>{t("profiles.needsPurchase")}</p>
          ) : (
            <>
              <ul className="security-profile-list">
                {historicalPositionSymbols.map((symbol) => {
                  const profile = securityProfiles.find(
                    (item) => item.positionSymbol === symbol,
                  );

                  return (
                    <li
                      key={symbol}
                      data-testid={`security-profile-status-${symbol}`}
                    >
                      <strong>
                        {openPositionSymbols.has(symbol) ? symbol : t("profiles.closed", { symbol })}
                      </strong>
                      <span>
                        {profile
                          ? t("profiles.mapped", {
                              symbol: profile.security.symbol,
                              exchange: profile.security.exchange,
                              assetType: t(`assetType.${profile.security.assetType}`),
                            })
                          : t("profiles.notMapped")}
                      </span>
                    </li>
                  );
                })}
              </ul>

              <SecurityProfileForm
                historicalPositionSymbols={historicalPositionSymbols}
                openPositionSymbols={openPositionSymbols}
                positionSymbol={profilePositionSymbol}
                providerSymbol={profileProviderSymbol}
                exchange={profileExchange}
                assetType={profileAssetType}
                lookupStatus={profileLookupStatus}
                lookupName={profileLookupName}
                lookupEnabled={Boolean(yahooBridgeUrl)}
                onSelectPosition={selectProfilePosition}
                onProviderSymbolChange={(symbol) => {
                  setProfileProviderSymbol(symbol);
                  resetProfileLookup();
                }}
                onProviderSymbolBlur={() => {
                  void lookupProfileForm();
                }}
                onExchangeChange={setProfileExchange}
                onAssetTypeChange={setProfileAssetType}
                onAutoFill={() => {
                  void lookupProfileForm();
                }}
                onSubmit={saveSecurityProfile}
              />
            </>
          )}
          </div>
        </details>
      )}
      </section>

        <nav className="mobile-bottom-nav" aria-label={t("nav.mobile")}>
          <NavLinks activeId={activeSection} ids={["dashboard", "portfolio", "transactions", "cash"]} />
          <button
            type="button"
            className={
              activeSection === "performance" || activeSection === "market-data" || activeSection === "settings"
                ? "nav-current"
                : undefined
            }
            aria-expanded={isMoreNavigationOpen}
            aria-controls="mobile-more-navigation"
            onClick={() => setIsMoreNavigationOpen((isOpen) => !isOpen)}
          >
            {t("nav.more")}
          </button>
          {isMoreNavigationOpen && (
            <div id="mobile-more-navigation" className="mobile-more-navigation">
              <NavLinks
                activeId={activeSection}
                ids={["performance", "market-data", "settings"]}
                onNavigate={() => setIsMoreNavigationOpen(false)}
              />
              <button type="button" onClick={openTransactionEntry}>
                {t("nav.addTransaction")}
              </button>
              <LanguageToggle className="language-toggle-more" />
            </div>
          )}
        </nav>
      </div>
    </main>
  );
}
