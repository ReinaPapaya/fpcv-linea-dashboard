import type { DatosIndex, MaestrosData, StoredRecord, TemporadaData } from '../types/sports';

const DB_NAME = 'fpcv_linea_db';
const DB_VERSION = 1;

const STORE_META = 'meta';
const STORE_MAESTROS = 'maestros';
const STORE_TEMPORADAS = 'temporadas';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible en este navegador'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_MAESTROS)) {
        db.createObjectStore(STORE_MAESTROS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_TEMPORADAS)) {
        db.createObjectStore(STORE_TEMPORADAS, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Error abriendo IndexedDB'));
  });
}

async function readRecord<T>(storeName: string, key: string): Promise<StoredRecord<T> | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve((req.result as StoredRecord<T> | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error(`Error leyendo ${storeName}/${key}`));
    tx.oncomplete = () => db.close();
  });
}

async function writeRecord<T>(storeName: string, key: string, data: T, fetchedAt = Date.now()): Promise<StoredRecord<T>> {
  const db = await openDatabase();
  const record: StoredRecord<T> = { key, data, fetchedAt };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(record);
    req.onerror = () => reject(req.error ?? new Error(`Error guardando ${storeName}/${key}`));
    tx.oncomplete = () => {
      db.close();
      resolve(record);
    };
    tx.onerror = () => reject(tx.error ?? new Error(`Error en transacción ${storeName}`));
  });
}

export async function getStoredIndex(): Promise<StoredRecord<DatosIndex> | null> {
  try {
    return await readRecord<DatosIndex>(STORE_META, 'datos-index');
  } catch {
    return null;
  }
}

export async function saveStoredIndex(data: DatosIndex, fetchedAt = Date.now()): Promise<StoredRecord<DatosIndex>> {
  return writeRecord(STORE_META, 'datos-index', data, fetchedAt);
}

export async function getStoredMaestros(): Promise<StoredRecord<MaestrosData> | null> {
  try {
    return await readRecord<MaestrosData>(STORE_MAESTROS, 'current');
  } catch {
    return null;
  }
}

export async function saveStoredMaestros(data: MaestrosData, fetchedAt = Date.now()): Promise<StoredRecord<MaestrosData>> {
  return writeRecord(STORE_MAESTROS, 'current', data, fetchedAt);
}

export function buildSeasonStorageKey(temporadaId: string, clubName?: string): string {
  const cleanClub = (clubName ?? '').trim().toLowerCase();
  return cleanClub ? `${temporadaId}__${cleanClub}` : temporadaId;
}

export async function getStoredTemporada(
  temporadaId: string,
  clubName?: string,
): Promise<StoredRecord<TemporadaData> | null> {
  try {
    return await readRecord<TemporadaData>(
      STORE_TEMPORADAS,
      buildSeasonStorageKey(temporadaId, clubName),
    );
  } catch {
    return null;
  }
}

export async function saveStoredTemporada(
  temporadaId: string,
  data: TemporadaData,
  fetchedAt = Date.now(),
  clubName?: string,
): Promise<StoredRecord<TemporadaData>> {
  return writeRecord(
    STORE_TEMPORADAS,
    buildSeasonStorageKey(temporadaId, clubName),
    data,
    fetchedAt,
  );
}
