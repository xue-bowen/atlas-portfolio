import { isOptionMark, optionMarkId, type OptionMark } from "../domain/options/optionMarks";

/**
 * Manual option marks live in their own database: they are user data (backed
 * up in schema v4), separate from the ledger record and from the derived
 * market-data cache. Opening it never touches the ledger database.
 */
export const OPTION_MARK_DATABASE_NAME = "atlas-portfolio-option-marks";
const DATABASE_VERSION = 1;
const STORE_NAME = "marks";

interface StoredOptionMark extends OptionMark {
  id: string;
}

export interface OptionMarkStore {
  readAll(): Promise<OptionMark[]>;
  put(mark: OptionMark): Promise<void>;
  remove(mark: Pick<OptionMark, "contractKey" | "date" | "source">): Promise<void>;
  /** Replaces every mark (restoring a v4 backup). */
  replaceAll(marks: readonly OptionMark[]): Promise<void>;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Option-mark request failed."));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Option-mark transaction aborted."));
    transaction.onerror = () => reject(transaction.error ?? new Error("Option-mark transaction failed."));
  });
}

function toStored(mark: OptionMark): StoredOptionMark {
  if (!isOptionMark(mark)) throw new Error("Option mark is invalid.");
  const clean: OptionMark = {
    contractKey: mark.contractKey,
    date: mark.date,
    markUsd: mark.markUsd,
    source: mark.source,
    ...(mark.note ? { note: mark.note } : {}),
  };
  return { ...clean, id: optionMarkId(clean) };
}

function fromStored(record: StoredOptionMark): OptionMark {
  const { id: _id, ...mark } = record;
  void _id;
  return mark;
}

export class IndexedDbOptionMarkStore implements OptionMarkStore {
  private databasePromise: Promise<IDBDatabase> | undefined;
  private readonly databaseName: string;
  private readonly factory: IDBFactory;

  constructor(databaseName = OPTION_MARK_DATABASE_NAME, factory: IDBFactory = globalThis.indexedDB) {
    this.databaseName = databaseName;
    this.factory = factory;
  }

  private database(): Promise<IDBDatabase> {
    this.databasePromise ??= new Promise<IDBDatabase>((resolve, reject) => {
      if (!this.factory) {
        reject(new Error("IndexedDB is unavailable in this browser."));
        return;
      }
      const request = this.factory.open(this.databaseName, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          this.databasePromise = undefined;
        };
        resolve(database);
      };
      request.onerror = () => reject(request.error ?? new Error("Unable to open option marks."));
      request.onblocked = () => reject(new Error("Option-mark storage is blocked by another tab."));
    }).catch((error: unknown) => {
      this.databasePromise = undefined;
      throw error;
    });
    return this.databasePromise;
  }

  async readAll(): Promise<OptionMark[]> {
    const database = await this.database();
    const transaction = database.transaction(STORE_NAME, "readonly");
    const completed = transactionComplete(transaction);
    const records = await requestResult(
      transaction.objectStore(STORE_NAME).getAll() as IDBRequest<StoredOptionMark[]>,
    );
    await completed;
    return records.filter(isOptionMark).map(fromStored);
  }

  async put(mark: OptionMark): Promise<void> {
    const record = toStored(mark);
    const database = await this.database();
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const completed = transactionComplete(transaction);
    transaction.objectStore(STORE_NAME).put(record);
    await completed;
  }

  async remove(mark: Pick<OptionMark, "contractKey" | "date" | "source">): Promise<void> {
    const database = await this.database();
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const completed = transactionComplete(transaction);
    transaction.objectStore(STORE_NAME).delete(optionMarkId(mark));
    await completed;
  }

  async replaceAll(marks: readonly OptionMark[]): Promise<void> {
    const records = marks.map(toStored);
    if (new Set(records.map((record) => record.id)).size !== records.length) {
      throw new Error("Option marks contain duplicate contract/date rows.");
    }
    const database = await this.database();
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const completed = transactionComplete(transaction);
    const store = transaction.objectStore(STORE_NAME);
    store.clear();
    for (const record of records) store.put(record);
    await completed;
  }

  async close(): Promise<void> {
    if (!this.databasePromise) return;
    const database = await this.databasePromise;
    database.close();
    this.databasePromise = undefined;
  }
}
