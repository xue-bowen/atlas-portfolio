import { useCallback, useEffect, useState } from "react";
import { IndexedDbOptionMarkStore, type OptionMarkStore } from "../../data/optionMarkStore";
import { optionMarkId, type OptionMark } from "../../domain/options/optionMarks";

let defaultStore: OptionMarkStore | undefined;

function getDefaultStore(): OptionMarkStore {
  defaultStore ??= new IndexedDbOptionMarkStore();
  return defaultStore;
}

export interface OptionMarksState {
  marks: OptionMark[];
  error: string;
  saveMark(mark: OptionMark): Promise<void>;
  deleteMark(mark: OptionMark): Promise<void>;
  replaceMarks(marks: readonly OptionMark[]): Promise<void>;
}

const NO_MARKS: OptionMark[] = [];

/**
 * Manual option marks. The marks database is only opened once the ledger has
 * an option event, so ledgers without options never create it.
 */
export function useOptionMarks(enabled: boolean, store?: OptionMarkStore): OptionMarksState {
  const [marks, setMarks] = useState<OptionMark[]>(NO_MARKS);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (store ?? getDefaultStore()).readAll().then(
      (loaded) => {
        if (!cancelled) setMarks(loaded);
      },
      (cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, store]);

  const saveMark = useCallback(
    async (mark: OptionMark) => {
      await (store ?? getDefaultStore()).put(mark);
      const id = optionMarkId(mark);
      setMarks((previous) => [...previous.filter((item) => optionMarkId(item) !== id), mark]);
      setError("");
    },
    [store],
  );

  const deleteMark = useCallback(
    async (mark: OptionMark) => {
      await (store ?? getDefaultStore()).remove(mark);
      const id = optionMarkId(mark);
      setMarks((previous) => previous.filter((item) => optionMarkId(item) !== id));
    },
    [store],
  );

  const replaceMarks = useCallback(
    async (next: readonly OptionMark[]) => {
      await (store ?? getDefaultStore()).replaceAll(next);
      setMarks([...next]);
      setError("");
    },
    [store],
  );

  return { marks: enabled ? marks : NO_MARKS, error, saveMark, deleteMark, replaceMarks };
}
