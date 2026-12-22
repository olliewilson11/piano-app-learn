import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const PAGE = '/test/fixtures/page.html';

/** Run fn(db, ...args) in the page, where db is the storage module. */
const inPage = (page, fn, ...args) => page.evaluate(async ([source, list]) => {
  const db = await import('/js/store/db.js');
  return (0, eval)(`(${source})`)(db, ...list);
}, [fn.toString(), args]);

test('saved pieces are listed in the order they were added, without their contents', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);

    const listed = await inPage(page, async (db) => {
      await db.savePiece({ id: 'b-first', title: 'Minuet', source: '<score-partwise/>' });
      await db.savePiece({ id: 'a-second', title: 'Sarabande', source: '<score-partwise version="4.0"/>' });
      return db.listPieces();
    });

    assert.deepEqual(listed, [{ id: 'b-first', title: 'Minuet' }, { id: 'a-second', title: 'Sarabande' }]);
  });
});

test('a piece saved as text is read back with identical text', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);

    const result = await inPage(page, async (db) => {
      const text = await (await fetch('/test/fixtures/two-hands.musicxml')).text();
      await db.savePiece({ id: 'p1', title: 'Two hands', source: text });
      const piece = await db.getPiece('p1');
      return { id: piece.id, title: piece.title, same: piece.source === text, length: piece.source.length };
    });

    assert.deepEqual({ id: result.id, title: result.title, same: result.same }, { id: 'p1', title: 'Two hands', same: true });
    assert.ok(result.length > 10000);
  });
});

test('a piece saved as a file is read back as a file with identical bytes', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);

    const result = await inPage(page, async (db) => {
      const file = await (await fetch('/test/fixtures/two-hands.mxl')).blob();
      await db.savePiece({ id: 'p2', title: 'Compressed', source: file });
      const piece = await db.getPiece('p2');
      const [before, after] = [new Uint8Array(await file.arrayBuffer()), new Uint8Array(await piece.source.arrayBuffer())];
      return { isBlob: piece.source instanceof Blob, size: after.length, same: before.length === after.length && before.every((b, i) => b === after[i]) };
    });

    assert.deepEqual(result, { isBlob: true, size: 1528, same: true });
  });
});

test('saving under an id that exists replaces the piece and keeps its place in the list', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);

    const result = await inPage(page, async (db) => {
      await db.savePiece({ id: 'one', title: 'Old title', source: 'old' });
      await db.savePiece({ id: 'two', title: 'Other', source: 'other' });
      await db.savePiece({ id: 'one', title: 'New title', source: 'new' });
      return { list: await db.listPieces(), source: (await db.getPiece('one')).source };
    });

    assert.deepEqual(result, { list: [{ id: 'one', title: 'New title' }, { id: 'two', title: 'Other' }], source: 'new' });
  });
});

test('progress is read back as it was saved, and an unknown piece has none', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);

    const result = await inPage(page, async (db) => {
      await db.saveProgress('starter', { cleanBars: [0, 1, 4], hand: 'left' });
      await db.saveProgress('starter', { cleanBars: [0, 1, 4, 5], hand: 'both' });
      return { known: await db.getProgress('starter'), unknown: await db.getProgress('nothing'), piece: await db.getPiece('nothing') };
    });

    assert.deepEqual(result, { known: { cleanBars: [0, 1, 4, 5], hand: 'both' }, unknown: null, piece: null });
  });
});

test('deleting a piece removes it and its progress', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);

    const result = await inPage(page, async (db) => {
      await db.savePiece({ id: 'keep', title: 'Keep', source: 'a' });
      await db.savePiece({ id: 'drop', title: 'Drop', source: 'b' });
      await db.saveProgress('drop', { cleanBars: [2], hand: 'right' });
      await db.deletePiece('drop');
      return { list: await db.listPieces(), piece: await db.getPiece('drop'), progress: await db.getProgress('drop') };
    });

    assert.deepEqual(result, { list: [{ id: 'keep', title: 'Keep' }], piece: null, progress: null });
  });
});

test('pieces and progress survive a page reload', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    await inPage(page, async (db) => {
      await db.savePiece({ id: 'p1', title: 'Kept', source: 'text of the piece' });
      await db.saveProgress('p1', { cleanBars: [3], hand: 'right' });
    });

    await page.reload();
    const after = await inPage(page, async (db) => ({
      list: await db.listPieces(), piece: await db.getPiece('p1'), progress: await db.getProgress('p1'),
    }));

    assert.deepEqual(after, {
      list: [{ id: 'p1', title: 'Kept' }],
      piece: { id: 'p1', title: 'Kept', source: 'text of the piece' },
      progress: { cleanBars: [3], hand: 'right' },
    });
  });
});

test('late coaching keeps the layout already in use and cannot resurrect a removed import', async () => {
  await withPage(async (page, baseUrl) => {
    await page.goto(baseUrl + PAGE);
    const result = await inPage(page, async (db) => {
      const plan = { span: 2, cues: ['Breathe'], patterns: ['flow'], simple: [6] };
      for (const id of ['local', 'removed', 'new']) {
        await db.savePiece({ id, title: id, source: '<score-partwise/>', awaitingCoach: true });
      }
      await db.getPiece('local', true);
      await db.deletePiece('removed');
      const attached = await Promise.all(['local', 'removed', 'new'].map(id => db.attachCoachPlan(id, plan)));
      return { attached, local: (await db.getPiece('local')).plan, removed: await db.getPiece('removed'),
        fresh: (await db.getPiece('new')).plan };
    });
    assert.deepEqual(result.attached, [true, false, true]);
    assert.deepEqual(result.local, { cues: ['Breathe'] });
    assert.equal(result.removed, null);
    assert.equal(result.fresh.span, 2);
  });
});
