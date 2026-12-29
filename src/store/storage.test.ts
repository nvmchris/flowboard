import { beforeEach, describe, expect, it } from 'vitest';
import { boardReducer } from './boardReducer';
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

  it('keeps archived cards through a save and load', () => {
    const board = boardReducer(createSeedBoard(), { type: 'card/archive', cardId: 'c4' });
    saveBoard(board);
    expect(loadBoard()).toEqual({ status: 'ok', board });
  });

  // Versions without the archive keep cards no column lists, so that is where archived cards live.
  it('stores archived cards among the cards, outside every column', () => {
    const board = boardReducer(createSeedBoard(), { type: 'card/archive', cardId: 'c4' });
    expect(board.version).toBe(1);
    expect(Object.keys(board)).toEqual(Object.keys(createSeedBoard()));
    expect(parseBoard(JSON.parse(JSON.stringify(board)))?.cards.c4).toEqual(board.cards.c4);
  });

  it('rejects a damaged archived card instead of dropping it', () => {
    const card = { id: 'old', title: 'Old', description: '', labelIds: [], priority: 'low', createdAt: 1 };
    const broken = [
      { ...card, archived: true },
      { ...card, archived: null },
      { ...card, archived: { at: 'now', columnId: 'todo' } },
      { ...card, archived: { at: 1 } },
      { ...card, title: 5, archived: { at: 1, columnId: 'todo' } },
    ];
    for (const value of broken) {
      const board = createSeedBoard();
      expect(parseBoard({ ...board, cards: { ...board.cards, old: value } }), JSON.stringify(value)).toBeNull();
    }
  });

  it('drops the archive mark from a card that a column still lists', () => {
    const board = createSeedBoard();
    board.cards.c4.archived = { at: 1, columnId: 'todo' };
    expect(parseBoard(board)?.cards.c4.archived).toBeUndefined();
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
