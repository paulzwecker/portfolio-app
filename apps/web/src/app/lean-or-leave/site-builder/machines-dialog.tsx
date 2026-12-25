import { useEffect, useRef, type ReactNode } from "react";

export function EquipmentDialog({
  title,
  action,
  cancel,
  apply,
  children,
}: {
  title: string;
  action: string;
  cancel: () => void;
  apply: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className="sb-dialog sbma-dialog"
      ref={ref}
      aria-label={title}
      onCancel={cancel}
    >
      <h2>{title}</h2>
      {children}
      <div>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button type="button" onClick={apply}>
          {action}
        </button>
      </div>
    </dialog>
  );
}
