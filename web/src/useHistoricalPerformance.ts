import { errorReason } from "./i18n/errorMessage";
import { messageRef, type MessageRef } from "./i18n/translate";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  calculateHistoricalPerformance,
  type HistoricalPerformanceResult,
  type HistoricalPerformanceSources,
  type ReadyHistoricalPerformance,
} from "./data/calculateHistoricalPerformance";
import {
  historicalPerformanceInputHash,
  loadStoredHistoricalPerformance,
  saveStoredHistoricalPerformance,
  type StoredHistoricalPerformance,
} from "./data/historicalPerformanceStorage";
import type { ValuationIssueGroup } from "./domain/historicalValuationCoverage";
import type { PositionSecurityMapping } from "./domain/calculateHoldingsValuation";
import type { LedgerEvent } from "./domain/ledger";
import type { OptionMark } from "./domain/options/optionMarks";

export const AUTO_CALCULATION_DELAY_MS = 500;
const NO_MARKS: readonly OptionMark[] = [];

type RunState =
  | { status: "IDLE" }
  | { status: "LOADING"; inputHash: string; completed: number; total: number }
  | { status: "DONE"; inputHash: string; result: HistoricalPerformanceResult };

export interface HistoricalPerformanceView {
  /** A calculation for the current inputs is running or about to start. */
  busy: boolean;
  progress?: { completed: number; total: number };
  shown?: {
    result: ReadyHistoricalPerformance;
    /** True when the shown result was calculated from different inputs. */
    stale: boolean;
    savedAt?: string;
  };
  unavailable?: { reasons: MessageRef[]; issueGroups: ValuationIssueGroup[] };
}

interface Options {
  ledger: readonly LedgerEvent[];
  profiles: readonly PositionSecurityMapping[];
  endingDate: string;
  /** Manual option marks; affect the result only while option contracts are open. */
  optionMarks?: readonly OptionMark[];
  /** Ledger loaded and personal: auto-calculation may run. */
  enabled: boolean;
  createSources: (startDate: string, endDate: string) => HistoricalPerformanceSources;
}

export function useHistoricalPerformance({
  ledger,
  profiles,
  endingDate,
  optionMarks = NO_MARKS,
  enabled,
  createSources,
}: Options): { view: HistoricalPerformanceView; recalculate: () => void } {
  const inputHash = useMemo(
    () => historicalPerformanceInputHash(ledger, profiles, endingDate, optionMarks),
    [ledger, profiles, endingDate, optionMarks],
  );
  const [run, setRun] = useState<RunState>({ status: "IDLE" });
  const [stored, setStored] = useState<StoredHistoricalPerformance | undefined>(
    () => loadStoredHistoricalPerformance(),
  );
  const controller = useRef<AbortController | null>(null);

  function startCalculation() {
    controller.current?.abort(new DOMException("Superseded", "AbortError"));
    const current = new AbortController();
    controller.current = current;
    const runHash = inputHash;
    setRun({ status: "LOADING", inputHash: runHash, completed: 0, total: 0 });

    const firstDate = ledger.reduce(
      (earliest, event) => (event.occurredAt < earliest ? event.occurredAt : earliest),
      endingDate,
    );
    let sources: HistoricalPerformanceSources;
    try {
      sources = createSources(firstDate, endingDate);
    } catch (error) {
      setRun({ status: "DONE", inputHash: runHash, result: failure(error) });
      return;
    }

    void calculateHistoricalPerformance(ledger, profiles, endingDate, sources, {
      signal: current.signal,
      optionMarks,
      onProgress: (completed, total) => {
        if (!current.signal.aborted) {
          setRun({ status: "LOADING", inputHash: runHash, completed, total });
        }
      },
    }).then(
      (result) => {
        if (current.signal.aborted) return;
        setRun({ status: "DONE", inputHash: runHash, result });
        if (result.status === "READY") {
          const record: StoredHistoricalPerformance = {
            version: 1,
            inputHash: runHash,
            savedAt: new Date().toISOString(),
            result,
          };
          saveStoredHistoricalPerformance(record);
          setStored(record);
        }
      },
      (error: unknown) => {
        if (current.signal.aborted) return;
        setRun({ status: "DONE", inputHash: runHash, result: failure(error) });
      },
    );
  }

  const autoStart = useEffectEvent(() => {
    const alreadyCurrent =
      stored?.inputHash === inputHash ||
      (run.status !== "IDLE" && run.inputHash === inputHash);
    if (!alreadyCurrent) startCalculation();
  });

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => autoStart(), AUTO_CALCULATION_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      // Inputs changed or the app unmounted: the running result is obsolete.
      controller.current?.abort(new DOMException("Superseded", "AbortError"));
    };
  }, [enabled, inputHash]);

  const done = run.status === "DONE" && run.inputHash === inputHash ? run.result : undefined;
  const loading = run.status === "LOADING" && run.inputHash === inputHash ? run : undefined;
  const pending =
    enabled && !done && !loading && stored?.inputHash !== inputHash;

  const view: HistoricalPerformanceView = { busy: Boolean(loading) || pending };
  if (loading && loading.total > 0) {
    view.progress = { completed: loading.completed, total: loading.total };
  }
  if (done?.status === "READY") {
    view.shown = { result: done, stale: false };
  } else if (done?.status === "UNAVAILABLE") {
    view.unavailable = { reasons: done.reasons, issueGroups: done.issueGroups };
  } else if (stored && enabled) {
    view.shown = {
      result: stored.result,
      stale: stored.inputHash !== inputHash,
      savedAt: stored.savedAt,
    };
  }

  return { view, recalculate: startCalculation };
}

function failure(error: unknown): HistoricalPerformanceResult {
  return {
    status: "UNAVAILABLE",
    reasons: [error instanceof Error
      ? messageRef("errors.calculationFailed", { detail: errorReason(error) })
      : messageRef("errors.history.failed")],
    issueGroups: [],
  };
}
