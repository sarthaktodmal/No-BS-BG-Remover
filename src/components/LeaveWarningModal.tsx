interface LeaveWarningModalProps {
  isOpen: boolean;
  onStay: () => void;
  onDiscard: () => void;
}

export function LeaveWarningModal({ isOpen, onStay, onDiscard }: LeaveWarningModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="ios-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-modal-title"
      aria-describedby="leave-modal-desc"
    >
      <div className="ios-modal-card animate-enter">
        <h2 id="leave-modal-title" className="ios-modal-title">
          Leave editor?
        </h2>
        <p id="leave-modal-desc" className="ios-modal-desc">
          Your unsaved background edits and crop changes will be lost if you leave this page.
        </p>
        <div className="ios-modal-actions">
          <button type="button" className="ios-btn ios-btn-secondary" onClick={onStay}>
            Stay in Editor
          </button>
          <button type="button" className="ios-btn ios-btn-primary" onClick={onDiscard}>
            Discard &amp; Leave
          </button>
        </div>
      </div>
    </div>
  );
}
