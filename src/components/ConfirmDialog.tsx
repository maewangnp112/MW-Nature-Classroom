import React from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  isDanger?: boolean;
  isBusy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  details = [],
  confirmLabel = 'ยืนยันดำเนินการ',
  cancelLabel = 'ยกเลิก',
  isDanger = false,
  isBusy = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#20372F]/65 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-[#518E45]/40 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
        <h3 className="text-xl font-display font-semibold text-[#20372F]">
          {title}
        </h3>
        <p className="text-sm text-[#20372F]/85 leading-relaxed">{description}</p>
        {details.length > 0 && (
          <ul className="bg-[#F9F6EB] border border-[#518E45]/30 rounded-lg p-3 space-y-1.5 text-xs text-[#20372F]">
            {details.map((item, idx) => (
              <li key={idx}>• {item}</li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            className="px-4 py-2 text-sm font-medium text-[#20372F] bg-[#F9F6EB] border border-[#518E45]/30 rounded-lg hover:bg-[#518E45]/15 transition-colors whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isBusy}
            className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors whitespace-nowrap ${
              isDanger
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-[#518E45] hover:bg-[#20372F]'
            } disabled:opacity-50`}
          >
            {isBusy ? 'กำลังดำเนินการ...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
