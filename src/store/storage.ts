import type { Board, Card, Column, Label, Priority } from '../types';

export const STORAGE_KEY = 'flowboard:board:v1';
export const BACKUP_KEY = `${STORAGE_KEY}:backup`;

const PRIORITIES: ReadonlySet<unknown> = new Set<Priority>(['low', 'medium', 'high']);

type Fields = Record<string, unknown>;

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null;
}

/** A missing text field is harmless to default; any other type would crash the UI. */
function text(value: unknown): string | null {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value : null;
}

function strings(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((v) => typeof v === 'string') ? value : null;
}

function parseCard(value: unknown, id: string): Card | null {
  if (!isObject(value)) return null;
  const title = text(value.title);
  const description = text(value.description);
  const labelIds = strings(value.labelIds ?? []);
  const dueDate = text(value.dueDate);
  if (title === null || description === null || labelIds === null || dueDate === null) return null;
  return {
    ...(value as unknown as Card),
    id,
    title,
    description,
    labelIds,
    priority: PRIORITIES.has(value.priority) ? (value.priority as Priority) : 'medium',
    dueDate: dueDate || undefined,
  };
}

function isArchiveMark(value: unknown): boolean {
  return isObject(value) && Number.isFinite(value.at) && typeof value.columnId === 'string';
}

function parseColumn(value: unknown, id: string): Column | null {
  if (!isObject(value)) return null;
  const title = text(value.title);
  const cardIds = strings(value.cardIds);
  if (title === null || cardIds === null) return null;
  const wipLimit = Number(value.wipLimit);
  return { ...(value as unknown as Column), id, title, cardIds, wipLimit: wipLimit > 0 ? wipLimit : undefined };
}

function parseLabel(value: unknown): Label | null {
  if (!isObject(value) || typeof value.id !== 'string') return null;
  const name = text(value.name);
  const color = text(value.color);
  return name === null || color === null ? null : { ...(value as unknown as Label), id: value.id, name, color };
}

/**
 * Validates an unknown value and fills in harmless gaps, so the result is safe to render and edit.
 * Returns null if the value cannot be used without losing data.
 */
export function parseBoard(value: unknown): Board | null {
  if (!isObject(value) || value.version !== 1 || typeof value.title !== 'string') return null;
  const columnOrder = strings(value.columnOrder);
  if (!columnOrder || !isObject(value.columns) || !isObject(value.cards) || !Array.isArray(value.labels)) return null;

  const labels = value.labels.map(parseLabel);
  if (!labels.every((label) => label !== null)) return null;

  const columns: Board['columns'] = {};
  const cards = { ...value.cards } as Board['cards'];
  for (const columnId of columnOrder) {
    if (!Object.hasOwn(value.columns, columnId)) return null;
    const column = parseColumn(value.columns[columnId], columnId);
    if (!column) return null;
    columns[columnId] = column;
    for (const cardId of column.cardIds) {
      if (!Object.hasOwn(value.cards, cardId)) return null;
      const card = parseCard(value.cards[cardId], cardId);
      if (!card) return null;
      delete card.archived; // A card on the board is not archived.
      cards[cardId] = card;
    }
  }

  // Archived cards are listed in no column. They are shown in the archive, so must be just as sound.
  const listed = new Set(columnOrder.flatMap((id) => columns[id].cardIds));
  for (const [cardId, raw] of Object.entries(value.cards)) {
    if (listed.has(cardId) || !isObject(raw) || !Object.hasOwn(raw, 'archived')) continue;
    const card = parseCard(raw, cardId);
    if (!card || !isArchiveMark(raw.archived)) return null;
    cards[cardId] = card;
  }

  return { version: 1, title: value.title, columnOrder, columns, cards, labels };
}

export type StoredBoard =
  | { status: 'empty' }
  | { status: 'ok'; board: Board }
  | { status: 'unreadable'; raw: string };

export function loadBoard(): StoredBoard {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return { status: 'empty' };
  }
  if (!raw) return { status: 'empty' };
  try {
    const board = parseBoard(JSON.parse(raw));
    if (board) return { status: 'ok', board };
  } catch {
    // Not JSON: unreadable.
  }
  return { status: 'unreadable', raw };
}

/**
 * Copies unreadable data aside, never replacing a different earlier backup.
 * Safe to call repeatedly. Returns the key holding the copy, or null if it could not be written.
 */
export function backupBoard(raw: string): string | null {
  try {
    for (let n = 1; ; n++) {
      const key = n === 1 ? BACKUP_KEY : `${BACKUP_KEY}:${n}`;
      const existing = localStorage.getItem(key);
      if (existing === raw) return key;
      if (existing === null) {
        localStorage.setItem(key, raw);
        return key;
      }
    }
  } catch {
    return null;
  }
}

export function saveBoard(board: Board): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(board));
  } catch {
    // Storage may be full or unavailable (private mode). The app keeps working in memory.
  }
}
