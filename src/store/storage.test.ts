import { beforeEach, describe, expect, it } from 'vitest';
import { createSeedBoard } from './seed';
import { BACKUP_KEY, STORAGE_KEY, backupBoard, loadBoard, parseBoard, saveBoard } from './storage';

describe('storage', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips a board through localStorage', () => {
    const board = createSeedBoard();
    saveBoard(board);
    expect(loadBoard()).toEqual({ status: 'ok', board });
  });

  it('tells missing data from unreadable data', () => {
    expect(loadBoard()).toEqual({ status: 'empty' });
    localStorage.setItem(STORAGE_KEY, '{not json');
    expect(loadBoard()).toEqual({ status: 'unreadable', raw: '{not json' });
  });

  it('rejects boards that would break the UI', () => {
    // JSON.parse gives an untyped deep copy that can be broken freely.
    type Loose = ReturnType<typeof JSON.parse>;
    const copy = (): Loose => JSON.parse(JSON.stringify(createSeedBoard()));
    const broken: Array<(board: Loose) => void> = [
      (b) => b.columns.todo.cardIds.push('ghost'),
      (b) => b.columns.todo.cardIds.push('toString'),
      (b) => (b.cards.c1 = null),
      (b) => (b.cards.c1.title = 5),
      (b) => (b.cards.c1.labelIds = 'lbl_bug'),
      (b) => (b.cards.c1.dueDate = 20261231),
      (b) => (b.columns.todo.title = {}),
      (b) => b.labels.push(null),
    ];
    for (const breakIt of broken) {
      const board = copy();
      breakIt(board);
      expect(parseBoard(board), breakIt.toString()).toBeNull();
    }
    expect(parseBoard({ hello: 'world' })).toBeNull();
  });

  it('fills harmless gaps instead of rejecting', () => {
    const board = JSON.parse(JSON.stringify(createSeedBoard()));
    delete board.cards.c1.labelIds;
    delete board.cards.c1.description;
    delete board.cards.c1.priority;
    board.columns.todo.wipLimit = null;
    const parsed = parseBoard(board);
    expect(parsed?.cards.c1).toMatchObject({ labelIds: [], description: '', priority: 'medium' });
    expect(parsed?.columns.todo.wipLimit).toBeUndefined();
  });

  it('never replaces a different backup', () => {
    expect(backupBoard('first')).toBe(BACKUP_KEY);
    expect(backupBoard('first')).toBe(BACKUP_KEY);
    expect(backupBoard('second')).toBe(`${BACKUP_KEY}:2`);
    expect(localStorage.getItem(BACKUP_KEY)).toBe('first');
  });
});
