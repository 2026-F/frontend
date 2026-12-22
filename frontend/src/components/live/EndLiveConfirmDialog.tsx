"use client";

type Props = {
  /** 종료하면 무엇이 어떻게 되는지 */
  description: string;
  title?: string;
  cancelLabel?: string;
  busyLabel?: string;
  /** 확인 버튼 문구. 예: "종료", "종료하고 나가기" */
  confirmLabel: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * 진행자가 방송을 끝내기 전에 띄우는 확인 창. 실수로 누른 종료 버튼이나 나가기로 방송이 바로 끝나지 않게 한다.
 * 종료 API는 확인을 누른 뒤에만 부른다. LivePortraitShell 안에 두어 영상 기둥 전체를 덮는다.
 */
export default function EndLiveConfirmDialog({
  description, confirmLabel, busy, onCancel, onConfirm,
  title = "방송을 종료할까요?", cancelLabel = "계속 방송", busyLabel = "종료 중...",
}: Props) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 px-6">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="end-live-title"
        aria-describedby="end-live-desc"
        className="w-full max-w-[320px] rounded-2xl bg-white p-5 text-copy-primary"
      >
        <p id="end-live-title" className="text-base font-bold">
          {title}
        </p>
        <p id="end-live-desc" className="mt-2 text-sm leading-6 text-copy-secondary">
          {description}
        </p>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            autoFocus
            className="h-11 flex-1 rounded-[10px] border border-[#dedfd9] text-sm font-semibold disabled:opacity-40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="h-11 flex-1 rounded-[10px] bg-[#e0443e] text-sm font-bold text-white disabled:opacity-40"
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
