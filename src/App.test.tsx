import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { BACKUP_KEY, STORAGE_KEY } from './store/storage';

beforeAll(() => {
  // jsdom does not implement <dialog> or matchMedia.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
});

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
});
