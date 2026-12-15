// Shared in-app confirmation dialog. Replaces native window.confirm so every destructive or
// irreversible action uses one consistent, accessible prompt (Escape / Cancel always safe).
import { useApp } from '../store/app';
import { Button, Modal } from './ui';

export function ConfirmHost() {
  const req = useApp((s) => s.confirmReq);
  const resolve = useApp((s) => s.resolveConfirm);
  if (!req) return null;
  return (
    <Modal
      open
      onClose={() => resolve(false)}
      title={req.title}
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={() => resolve(false)}>Cancel</Button>
          <Button variant={req.danger ? 'danger' : 'primary'} onClick={() => resolve(true)}>
            {req.confirmLabel ?? 'Confirm'}
          </Button>
        </div>
      }
    >
      <p className="text-sm text-neutral-600 dark:text-neutral-300">{req.message}</p>
    </Modal>
  );
}
