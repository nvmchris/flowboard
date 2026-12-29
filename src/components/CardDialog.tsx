import { useState, type CSSProperties } from 'react';
import type { Board, Card, Priority } from '../types';
import type { BoardAction } from '../store/boardReducer';
import { findColumnOfCard } from '../store/boardReducer';
import { Dialog } from './Dialog';
import { ArchiveIcon, TrashIcon } from './Icons';

interface Props {
  board: Board;
  card: Card;
  dispatch: (action: BoardAction) => void;
  onDelete: (card: Card) => void;
  onArchive: (card: Card) => void;
  onClose: () => void;
}

const PRIORITIES: Priority[] = ['low', 'medium', 'high'];

export function CardDialog({ board, card, dispatch, onDelete, onArchive, onClose }: Props) {
  // Only what the user changed is kept and saved; other fields follow changes from other tabs.
  const [edits, setEdits] = useState<Partial<Card>>({});
  const [pickedColumnId, setPickedColumnId] = useState<string | null>(null);
  const draft = { ...card, ...edits };
  const deleted = !Object.hasOwn(board.cards, card.id);
  const archived = !deleted && board.cards[card.id].archived !== undefined;
  const column = findColumnOfCard(board, card.id);
  const fallbackColumnId = column?.id ?? board.columnOrder[0];
  const columnId = pickedColumnId && board.columns[pickedColumnId] ? pickedColumnId : fallbackColumnId;

  function edit(changes: Partial<Card>) {
    setEdits((e) => ({ ...e, ...changes }));
  }

  function save() {
    if (deleted) {
      if (!columnId) return;
      dispatch({ type: 'card/add', columnId, card: { ...draft, title: draft.title.trim() || card.title } });
    } else {
      if (Object.keys(edits).length > 0) dispatch({ type: 'card/update', cardId: card.id, changes: edits });
      if (column && columnId !== column.id) {
        dispatch({ type: 'card/move', cardId: card.id, toColumnId: columnId, toIndex: Infinity });
      }
    }
    onClose();
  }

  /** Saves pending edits first, so archiving does not lose them. */
  function archive() {
    save();
    onArchive({ ...draft, title: draft.title.trim() || card.title });
  }

  function toggleLabel(id: string) {
    edit({ labelIds: draft.labelIds.includes(id) ? draft.labelIds.filter((l) => l !== id) : [...draft.labelIds, id] });
  }

  return (
    <Dialog
      title="Edit card"
      onClose={onClose}
      footer={
        <>
          {!deleted && !archived && (
            <>
              <button type="button" className="btn btn--danger-ghost" onClick={() => onDelete(card)}>
                <TrashIcon size={15} /> Delete
              </button>
              <button type="button" className="btn btn--ghost" onClick={archive}>
                <ArchiveIcon size={15} /> Archive
              </button>
            </>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={deleted && !columnId}>
            {deleted ? 'Restore card' : 'Save changes'}
          </button>
        </>
      }
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {deleted && (
          <p role="alert">This card was deleted, possibly in another tab. Restore it to keep your text.</p>
        )}

        <label className="field">
          <span className="field__label">Title</span>
          <input
            className="input"
            value={draft.title}
            autoFocus
            onChange={(e) => edit({ title: e.target.value })}
          />
        </label>

        <label className="field">
          <span className="field__label">Description</span>
          <textarea
            className="input"
            rows={4}
            placeholder="Add more details…"
            value={draft.description}
            onChange={(e) => edit({ description: e.target.value })}
          />
        </label>

        {archived && (
          <p role="alert">This card was archived, possibly in another tab. Saving keeps it in the archive.</p>
        )}

        <div className="field-row">
          {!archived && (
            <label className="field">
              <span className="field__label">Column</span>
              <select
                className="input"
                value={columnId}
                onChange={(e) => setPickedColumnId(e.target.value)}
              >
                {board.columnOrder.map((id) => (
                  <option key={id} value={id}>{board.columns[id].title}</option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span className="field__label">Due date</span>
            <input
              className="input"
              type="date"
              value={draft.dueDate ?? ''}
              onChange={(e) => edit({ dueDate: e.target.value || undefined })}
            />
          </label>
        </div>

        <fieldset className="field">
          <legend className="field__label">Priority</legend>
          <div className="segmented">
            {PRIORITIES.map((p) => (
              <button
                key={p}
                type="button"
                className={`segmented__item segmented__item--${p}`}
                aria-pressed={draft.priority === p}
                onClick={() => edit({ priority: p })}
              >
                <span className={`priority__dot priority--${p}`} />
                {p[0].toUpperCase() + p.slice(1)}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="field">
          <legend className="field__label">Labels</legend>
          <div className="label-picker">
            {board.labels.map((label) => (
              <button
                key={label.id}
                type="button"
                className="label-toggle"
                style={{ '--label': label.color } as CSSProperties}
                aria-pressed={draft.labelIds.includes(label.id)}
                onClick={() => toggleLabel(label.id)}
              >
                {label.name}
              </button>
            ))}
          </div>
        </fieldset>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
