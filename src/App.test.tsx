import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { boardReducer, type BoardAction } from './store/boardReducer';
import { createSeedBoard } from './store/seed';
import { BACKUP_KEY, STORAGE_KEY, loadBoard, saveBoard } from './store/storage';

beforeAll(() => {
  // jsdom does not implement <dialog> or matchMedia.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
});

/** Another tab applies `action` to the stored board. */
function otherTab(action: BoardAction) {
  const stored = loadBoard();
  saveBoard(boardReducer(stored.status === 'ok' ? stored.board : createSeedBoard(), action));
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
  });
}

function storedBoard() {
  const stored = loadBoard();
  if (stored.status !== 'ok') throw new Error('no board stored');
  return stored.board;
}

describe('App', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('backs up an unreadable board before saving and says so', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    expect(localStorage.getItem(BACKUP_KEY)).toBe('{not json');
    expect(localStorage.getItem(`${BACKUP_KEY}:2`)).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('could not be read');
    expect(screen.getByRole('button', { name: 'Download data' })).toBeInTheDocument();
  });

  it('keeps the original when the backup cannot be written', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    render(<App />);
    vi.restoreAllMocks();
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{not json');
    expect(screen.getByRole('alert')).toHaveTextContent('will not be saved');
  });

  it('renders the demo board on first visit', () => {
    render(<App />);
    expect(screen.getByRole('region', { name: 'Backlog column' })).toBeInTheDocument();
    expect(screen.getByText('Export board as JSON')).toBeInTheDocument();
  });

  it('adds a card to a column', async () => {
    const user = userEvent.setup();
    render(<App />);
    const todo = screen.getByRole('region', { name: 'To Do column' });
    await user.click(within(todo).getByRole('button', { name: /add card/i }));
    await user.type(within(todo).getByPlaceholderText('What needs to be done?'), 'Ship v1{Enter}');
    expect(within(todo).getByText('Ship v1')).toBeInTheDocument();
  });

  it('filters cards with the search box', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole('searchbox', { name: 'Search cards' }), 'dark mode');
    expect(screen.getByText('Polish dark mode palette')).toBeInTheDocument();
    expect(screen.queryByText('Export board as JSON')).not.toBeInTheDocument();
  });

  it('deletes a card and restores it with undo', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByText('Card cover images'));
    await user.click(screen.getByRole('button', { name: /delete/i }));
    expect(screen.queryByText('Card cover images')).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('status', { name: 'Notifications' })).getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Card cover images')).toBeInTheDocument();
  });

  it('keeps typed text in the card editor and saves only what was changed', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByText('Card cover images'));
    const title = screen.getByRole('textbox', { name: 'Title' });
    await user.clear(title);
    await user.type(title, 'My title');
    const cardId = Object.values(storedBoard().cards).find((c) => c.title === 'Card cover images')!.id;
    otherTab({ type: 'card/update', cardId, changes: { title: 'Their title', description: 'Their text' } });
    otherTab({ type: 'card/move', cardId, toColumnId: 'done', toIndex: 0 });
    expect(title).toHaveValue('My title');
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveValue('Their text');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(storedBoard().cards[cardId]).toMatchObject({ title: 'My title', description: 'Their text' });
    expect(storedBoard().columns.done.cardIds[0]).toBe(cardId);
  });

  it('keeps the editor open when its card is deleted elsewhere and can restore it', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByText('Card cover images'));
    await user.type(screen.getByRole('textbox', { name: 'Description' }), ' my notes');
    const cardId = Object.values(storedBoard().cards).find((c) => c.title === 'Card cover images')!.id;
    otherTab({ type: 'card/update', cardId, changes: { priority: 'high' } });
    otherTab({ type: 'card/delete', cardId });
    expect(screen.getByRole('alert')).toHaveTextContent('deleted');
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Restore card' }));
    expect(storedBoard().cards[cardId].description).toContain('my notes');
    expect(storedBoard().cards[cardId].priority).toBe('high');
  });

  it('does not undo a rename made elsewhere when a column title is left unchanged', async () => {
    const user = userEvent.setup();
    render(<App />);
    otherTab({ type: 'column/rename', columnId: 'todo', title: 'Next' });
    await user.dblClick(screen.getByRole('heading', { name: 'Next' }));
    expect(screen.getByRole('textbox', { name: 'Column title' })).toHaveValue('Next');
    await user.tab();
    expect(storedBoard().columns.todo.title).toBe('Next');
  });

  it('withdraws the undo offer of a toast after a remote change', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByText('Card cover images'));
    await user.click(screen.getByRole('button', { name: /delete/i }));
    otherTab({ type: 'board/rename', title: 'Remote' });
    const toasts = screen.getByRole('status', { name: 'Notifications' });
    expect(within(toasts).queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  async function openArchive(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Board actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Archived cards' }));
    return screen.getByRole('dialog', { name: 'Archived cards' });
  }

  async function archiveColumn(user: ReturnType<typeof userEvent.setup>, title: string) {
    await user.click(screen.getByRole('button', { name: `Actions for ${title}` }));
    await user.click(screen.getByRole('menuitem', { name: 'Archive all cards' }));
  }

  it('archives a card from the editor, keeping its edits, and undoes it', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByText('Card cover images'));
    await user.type(screen.getByRole('textbox', { name: 'Title' }), ' v2');
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(screen.queryByText('Card cover images v2')).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('status', { name: 'Notifications' })).getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Card cover images v2')).toBeInTheDocument();
  });

  it('archives a column and leaves those cards out of counts, progress and filters', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByTitle('2 of 9 cards done')).toBeInTheDocument();
    await archiveColumn(user, 'Done');
    expect(screen.getByTitle('0 of 7 cards done')).toBeInTheDocument();
    const done = screen.getByRole('region', { name: 'Done column' });
    expect(within(done).getByTitle('Cards')).toHaveTextContent('0');
    await user.type(screen.getByRole('searchbox', { name: 'Search cards' }), 'Drag & drop');
    expect(screen.queryByText('Drag & drop between columns')).not.toBeInTheDocument();
  });

  it('lists archived cards newest first, searches by title and restores', async () => {
    const user = userEvent.setup();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    render(<App />);
    await archiveColumn(user, 'Done');
    now.mockReturnValue(2_000);
    await archiveColumn(user, 'To Do');
    const dialog = await openArchive(user);
    const titles = () => within(dialog).queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles().slice(0, 2)).toEqual(['Keyboard shortcuts cheat sheet', 'Fix card flicker on fast drag']);
    expect(titles()).toHaveLength(4);

    const search = within(dialog).getByRole('searchbox', { name: 'Search archive by title' });
    await user.type(search, 'FLICKER');
    expect(titles()).toEqual(['Fix card flicker on fast drag']);
    await user.click(within(dialog).getByRole('button', { name: 'Restore “Fix card flicker on fast drag”' }));
    expect(within(dialog).getByText('No matching cards')).toBeInTheDocument();
    expect(search).toHaveFocus();
    expect(storedBoard().columns.todo.cardIds).toEqual(['c5']);
  });

  it('deletes an archived card for good, with undo inside the dialog', async () => {
    const user = userEvent.setup();
    render(<App />);
    await archiveColumn(user, 'Done');
    const dialog = await openArchive(user);
    await user.click(within(dialog).getByRole('button', { name: 'Delete “Drag & drop between columns” permanently' }));
    expect(storedBoard().cards.c8).toBeUndefined();
    await user.click(within(dialog).getByRole('button', { name: 'Undo' }));
    expect(storedBoard().cards.c8.archived).toBeDefined();
  });

  it('says when an open card was archived elsewhere', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByText('Card cover images'));
    otherTab({ type: 'card/archive', cardId: 'c3' });
    expect(screen.getByRole('alert')).toHaveTextContent('archived');
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(storedBoard().cards.c3.archived).toBeDefined();
  });

  it('imports a board together with its archive', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    const board = boardReducer(createSeedBoard(), { type: 'card/archive', cardId: 'c3' });
    const file = new File([JSON.stringify(board)], 'board.json', { type: 'application/json' });
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file);
    const dialog = await openArchive(user);
    expect(within(dialog).getByRole('heading', { name: 'Card cover images' })).toBeInTheDocument();
  });
});
