import { kstDate } from './examScheduleModel';

const STORE_NAME = 'quota';
const DAILY_LIMIT = 3;

export async function consumeGuestAdmission(): Promise<boolean> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('leet-guest-admission', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  try {
    return await new Promise<boolean>((resolve, reject) => {
      // An IndexedDB read-write transaction serializes requests from different tabs.
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get('daily');
      let allowed = false;

      request.onsuccess = () => {
        const date = kstDate(new Date());
        const previous = request.result as { date: string; count: number } | undefined;
        const count = previous?.date === date ? previous.count : 0;
        if (count >= DAILY_LIMIT) return;

        store.put({ date, count: count + 1 }, 'daily');
        allowed = true;
      };
      transaction.oncomplete = () => resolve(allowed);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}
