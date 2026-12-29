import { useRef, useState, type ReactNode } from 'react';
import type { Board, Card } from '../types';
import { Dialog } from './Dialog';

interface Props {
  board: Board;
  onRestore: (card: Card) => void;
  onDelete: (card: Card) => void;
  onClose: () => void;
  /** Rendered inside the modal, where its buttons can be reached. */
  children?: ReactNode;
}

export function ArchiveDialog({ board, onRestore, onDelete, onClose, children }: Props) {
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const archived = Object.values(board.cards)
    .filter((card) => card?.archived)
    .sort((a, b) => b.archived!.at - a.archived!.at);
  const matches = archived.filter((card) => card.title.toLowerCase().includes(query.trim().toLowerCase()));

  /** The pressed button disappears with its row, so focus moves to the search box. */
  function act(action: (card: Card) => void, card: Card) {
    action(card);
    searchRef.current?.focus();
  }

  return (
    <Dialog title="Archived cards" onClose={onClose}>
      <div className="form">
        <input
          ref={searchRef}
          className="input"
          type="search"
          placeholder="Search by title…"
          aria-label="Search archive by title"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {matches.length === 0 ? (
          <p className="archive__empty">{archived.length === 0 ? 'No archived cards' : 'No matching cards'}</p>
        ) : (
          <ul className="archive">
            {matches.map((card) => (
              <li key={card.id} className="archive__item">
                <div className="archive__text">
                  <h3 className="archive__title">{card.title}</h3>
                  <span className="archive__meta">
                    Archived {new Date(card.archived!.at).toLocaleDateString()}
                  </span>
                </div>
                <div className="archive__actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    aria-label={`Restore “${card.title}”`}
                    onClick={() => act(onRestore, card)}
                  >
                    Restore
                  </button>
                  <button
                    type="button"
                    className="btn btn--danger-ghost btn--sm"
                    aria-label={`Delete “${card.title}” permanently`}
                    onClick={() => act(onDelete, card)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {children}
    </Dialog>
  );
}
