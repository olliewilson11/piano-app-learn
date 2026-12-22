// Pieces and practice progress, kept on the device in IndexedDB. Nothing here goes over the network.

const NAME = 'piano-practice', VERSION = 1;
let opening = null;
let lastStamp = 0;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('pieces')) db.createObjectStore('pieces', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('progress')) db.createObjectStore('progress', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opening = null; reject(request.error); };
  });
  return opening;
}

/**
 * Run work(stores, done) in one transaction over the named stores.
 * Resolves with whatever work passed to done(), once the transaction has completed.
 */
async function transact(names, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    work(Object.fromEntries(names.map((name) => [name, tx.objectStore(name)])), (value) => { result = value; });
  });
}

/** A time stamp that always grows, so pieces added in the same millisecond keep their order. */
function stamp() {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return lastStamp;
}

/** Save a piece. source is MusicXML text or a file Blob. An existing id is replaced and keeps its place. */
export async function savePiece({ id, title, source, plan, awaitingCoach = false }) {
  // A file is stored as plain bytes: older iPhones cannot be trusted to store Blobs.
  const content = typeof source === 'string' ? { text: source } : { bytes: await source.arrayBuffer(), type: source.type };
  await transact(['pieces'], 'readwrite', ({ pieces }) => {
    const existing = pieces.get(id);
    existing.onsuccess = () => pieces.put({ id, title, plan, awaitingCoach, ...content, added: existing.result?.added ?? stamp() });
  });
}

/** Every saved piece as { id, title }, oldest first. */
export function listPieces() {
  return transact(['pieces'], 'readonly', ({ pieces }, done) => {
    const all = pieces.getAll();
    all.onsuccess = () => done(all.result.sort((a, b) => a.added - b.added).map(({ id, title,plan }) => ({ id, title,...(plan?{plan}:{}) })));
  });
}

/** One piece as { id, title, source }, or null when there is none with that id. */
export function getPiece(id, reserveLayout = false) {
  return transact(['pieces'], reserveLayout ? 'readwrite' : 'readonly', ({ pieces }, done) => {
    const found = pieces.get(id);
    found.onsuccess = () => {
      const piece = found.result;
      // Reserve local boundaries and arrangements as soon as the first score is opened.
      if (reserveLayout && piece?.awaitingCoach && !piece.localLayout) {
        piece.localLayout = true;
        pieces.put(piece);
      }
      done(piece ? { id: piece.id, title: piece.title, ...(piece.plan ? {plan:piece.plan} : {}), source: piece.text ?? new Blob([piece.bytes], { type: piece.type }) } : null);
    };
  });
}

// Attach to the existing record only. A delayed response must never restore a deleted score.
export function attachCoachPlan(id, plan) {
  return transact(['pieces'], 'readwrite', ({ pieces }, done) => {
    const found = pieces.get(id);
    found.onsuccess = () => {
      const piece = found.result;
      if (!piece?.awaitingCoach) return done(false);
      if (plan) piece.plan = piece.localLayout ? { cues: plan.cues } : plan;
      delete piece.awaitingCoach;
      delete piece.localLayout;
      pieces.put(piece);
      done(true);
    };
  });
}

/** Remove a piece and its progress. */
export async function deletePiece(id) {
  await transact(['pieces', 'progress'], 'readwrite', ({ pieces, progress }) => {
    pieces.delete(id);
    progress.delete(id);
    for(const level of ['Beginner','Easy','Intermediate','Advanced'])progress.delete(id+'@'+level);
  });
}

/** Remember which bars went clean and which hand was being practised. */
export async function saveProgress(id, { cleanBars, hand }) {
  await transact(['progress'], 'readwrite', ({ progress }) => { progress.put({ id, cleanBars: [...cleanBars], hand }); });
}

/** { cleanBars, hand } for a piece, or null when nothing has been saved for it. */
export function getProgress(id) {
  return transact(['progress'], 'readonly', ({ progress }, done) => {
    const found = progress.get(id);
    found.onsuccess = () => done(found.result ? { cleanBars: found.result.cleanBars, hand: found.result.hand } : null);
  });
}
