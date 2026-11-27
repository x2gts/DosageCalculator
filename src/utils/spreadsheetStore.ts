import type {
  PdfParseResult,
  SheetColumnMapping,
  SpreadsheetParseResult,
} from './documentParser';

export interface SavedSpreadsheetRecord {
  id: string;
  kind: 'spreadsheet';
  fileName: string;
  savedAt: string;
  preview: SpreadsheetParseResult;
  includedSheetIndices: number[];
  sheetMappings: Record<number, SheetColumnMapping>;
}

export interface SavedPdfRecord {
  id: string;
  kind: 'pdf';
  fileName: string;
  savedAt: string;
  preview: PdfParseResult;
}

export type SavedDocumentRecord = SavedSpreadsheetRecord | SavedPdfRecord;

const DB_NAME = 'dosagecalculator_docs_v1';
const STORE_NAME = 'documents';
const COOKIE_NAME = 'dc_saved_docs_meta';

function setSummaryCookie(records: SavedDocumentRecord[]): void {
  if (typeof document === 'undefined') return;
  try {
    const meta = records.slice(0, 10).map((r) => ({
      id: r.id,
      name: r.fileName,
      kind: r.kind,
    }));
    const encoded = encodeURIComponent(JSON.stringify(meta));
    // Persist for 1 year, SameSite=Lax (works on GitHub Pages HTTPS and localhost)
    document.cookie = `${COOKIE_NAME}=${encoded}; max-age=31536000; path=/; SameSite=Lax`;
  } catch {
    // Ignore cookie errors in restricted environments
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function loadSavedDocuments(): Promise<SavedDocumentRecord[]> {
  try {
    const db = await openDb();
    return await new Promise<SavedDocumentRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result as SavedDocumentRecord[]) ?? [];
        records.sort(
          (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime()
        );
        resolve(records);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveDocumentRecord(record: SavedDocumentRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    const all = await loadSavedDocuments();
    setSummaryCookie(all);
  } catch {
    // Silently ignore storage quota / private mode issues
  }
}

export async function deleteDocumentRecord(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    const all = await loadSavedDocuments();
    setSummaryCookie(all);
  } catch {
    // Ignore errors
  }
}
