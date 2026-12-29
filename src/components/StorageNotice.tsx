import type { Recovery } from '../store/useBoard';
import { downloadFile } from '../utils/download';

export function StorageNotice({ recovery }: { recovery: Recovery }) {
  return (
    <div className="storage-notice" role="alert">
      <span>
        {recovery.backupKey
          ? `Your saved board could not be read, so the demo board is shown. A copy is kept in this browser under “${recovery.backupKey}”.`
          : 'Your saved board could not be read or backed up. It is left untouched, so changes made now will not be saved.'}
      </span>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        onClick={() => downloadFile('flowboard-unreadable-board.json', recovery.raw, 'application/json')}
      >
        Download data
      </button>
    </div>
  );
}
