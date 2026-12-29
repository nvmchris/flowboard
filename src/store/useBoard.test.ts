import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Board } from '../types';
import { boardReducer } from './boardReducer';
import { createSeedBoard } from './seed';
import { STORAGE_KEY, saveBoard } from './storage';
import { useBoard } from './useBoard';

/** What the browser does in this tab after another tab wrote to storage. */
function otherTabWrites(value: Board | string) {
  localStorage.setItem(STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value));
  announce(STORAGE_KEY);
}

function announce(key: string | null) {
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key }));
  });
}

const renamed = (title: string) => boardReducer(createSeedBoard(), { type: 'board/rename', title });
const stored = (): Board => JSON.parse(localStorage.getItem(STORAGE_KEY)!);
const open = () => renderHook(useBoard, { wrapper: StrictMode });

describe('useBoard with a second tab', () => {
  beforeEach(() => {
    localStorage.clear();
    saveBoard(createSeedBoard());
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows the other tab’s change and builds later edits on it', () => {
    const { result } = open();
    otherTabWrites(renamed('Remote'));
    expect(result.current.board.title).toBe('Remote');
    act(() => result.current.dispatch({ type: 'column/add', title: 'Later', id: 'later' }));
    expect(stored().title).toBe('Remote');
    expect(stored().columns.later).toBeDefined();
  });

  it('does not write anything on opening or on taking over a remote board', () => {
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const { result } = open();
    expect(write).not.toHaveBeenCalled();
    otherTabWrites(renamed('Remote'));
    expect(result.current.board.title).toBe('Remote');
    expect(write).toHaveBeenCalledTimes(1); // the other tab's own write
  });

  it('saves again when undo returns to the board it opened with', () => {
    const { result } = open();
    act(() => result.current.dispatch({ type: 'board/rename', title: 'Local' }));
    act(() => result.current.undo());
    expect(stored().title).toBe(createSeedBoard().title);
  });

  it('forgets undo history, which would revert the other tab', () => {
    const { result } = open();
    act(() => result.current.dispatch({ type: 'board/rename', title: 'Local' }));
    otherTabWrites(renamed('Remote'));
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.undo());
    expect(stored().title).toBe('Remote');
  });

  it.each([
    ['invalid', '{not json'],
    ['newer-version', JSON.stringify({ ...createSeedBoard(), version: 2 })],
  ])('keeps its board and leaves %s data alone', (_, raw) => {
    const { result } = open();
    otherTabWrites(raw);
    expect(result.current.board.title).toBe(createSeedBoard().title);
    expect(result.current.recovery).toMatchObject({ raw, backupKey: null, fromOtherTab: true });
    act(() => result.current.dispatch({ type: 'board/rename', title: 'Local' }));
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);

    otherTabWrites(renamed('Readable again'));
    expect(result.current.recovery).toBeNull();
    expect(result.current.board.title).toBe('Readable again');
  });

  it.each([
    ['clears storage', null],
    ['removes the board', STORAGE_KEY],
  ])('keeps its board when the other tab %s, and saves it with the next edit', (_, key) => {
    const { result } = open();
    localStorage.clear();
    announce(key);
    expect(result.current.board.title).toBe(createSeedBoard().title);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    act(() => result.current.dispatch({ type: 'board/rename', title: 'Local' }));
    expect(stored().title).toBe('Local');
  });

  it('keeps the remote change when a running drag is cancelled', () => {
    const { result } = open();
    act(() => result.current.beginTransaction());
    act(() => result.current.dispatch({ type: 'card/move', cardId: 'c1', toColumnId: 'todo', toIndex: 0 }));
    const remote = renamed('Remote');
    otherTabWrites(remote);
    act(() => result.current.dispatch({ type: 'card/move', cardId: 'c1', toColumnId: 'todo', toIndex: 1 }));
    act(() => result.current.cancelTransaction());
    expect(result.current.board.title).toBe('Remote');
    expect(stored()).toEqual(remote);
  });
});
