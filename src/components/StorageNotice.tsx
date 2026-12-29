import type { Recovery } from '../store/useBoard';
import { downloadFile } from '../utils/download';

function message({ backupKey, fromOtherTab }: Recovery): string {
  if (fromOtherTab) {
    return 'Another tab saved data this one cannot read. It is left untouched, so changes made here will not be saved. Export anything you need, then reload.';
  }
  return backupKey
    ? `Your saved board could not be read, so the demo board is shown. A copy is kept in this browser under “${backupKey}”.`
    : 'Your saved board could not be read or backed up. It is left untouched, so changes made now will not be saved.';
}

export function StorageNotice({ recovery }: { recovery: Recovery }) {
  return (
    <div className="storage-notice" role="alert">
      <span>{message(recovery)}</span>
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
