import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { useId } from "react";

type ConfirmActionDialogProps = {
  title: string;
  description: string;
  summary?: string;
  confirmLabel: string;
  busyLabel?: string;
  eyebrow?: string;
  tone: "danger" | "primary";
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

export function ConfirmActionDialog({
  title,
  description,
  summary,
  confirmLabel,
  busyLabel = "Đang xử lý...",
  eyebrow = "XÁC NHẬN THAO TÁC",
  tone,
  busy = false,
  onConfirm,
  onClose,
}: ConfirmActionDialogProps) {
  const titleId = useId();
  const descriptionId = useId();

  function closeIfAllowed() {
    if (!busy) onClose();
  }

  return (
    <div
      className="payment-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeIfAllowed();
      }}
    >
      <div
        className={`payment-dialog confirm-action-dialog ${tone}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            closeIfAllowed();
          }
        }}
      >
        <div className="payment-dialog-header">
          <div className="confirm-action-heading">
            <span className="confirm-action-icon">
              {tone === "danger" ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
            </span>
            <div>
              <p className="payment-dialog-eyebrow">{eyebrow}</p>
              <h2 id={titleId}>{title}</h2>
            </div>
          </div>
          <button
            className="payment-dialog-close"
            type="button"
            aria-label="Đóng cửa sổ xác nhận"
            disabled={busy}
            onClick={closeIfAllowed}
          >
            <X size={18} />
          </button>
        </div>

        <div className="confirm-action-content">
          {summary && <p className="payment-dialog-order">{summary}</p>}
          <p id={descriptionId}>{description}</p>
        </div>

        <div className="payment-dialog-actions">
          <button
            className="button button-secondary"
            type="button"
            autoFocus
            disabled={busy}
            onClick={closeIfAllowed}
          >
            Quay lại
          </button>
          <button
            className={`button ${tone === "danger" ? "button-danger" : "button-primary"}`}
            type="button"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
