"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResearchEditor, type Section } from "./research-editor";
type Target = {
  company: string;
  scope: string;
  context?: string;
  disabled: boolean;
};
type Props = Target & {
  document: "Model condition" | "Decision note";
  sections: Section[];
  onApply: (values: Record<string, string>) => void;
};

function Dialog({ close, ...props }: Props & { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={props.document}
      className="m-auto max-h-[95dvh] w-[96vw] max-w-6xl overflow-y-auto rounded-xl border bg-background p-3 text-foreground backdrop:bg-black/60 sm:p-5"
      onCancel={close}
    >
      <ResearchEditor
        {...props}
        submit="Apply to form"
        onClose={close}
        onSave={async (values) => {
          props.onApply(values);
          close();
          return true;
        }}
      >
        <p className="text-muted-foreground">
          Review these edits before returning to the form. You can still change
          them before submitting.
        </p>
      </ResearchEditor>
    </dialog>
  );
}
export function WritingDialog(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={props.disabled}
        onClick={() => setOpen(true)}
      >
        <MessageSquareText />
        Edit &amp; discuss
      </Button>
      {open &&
        createPortal(
          <Dialog {...props} close={() => setOpen(false)} />,
          document.body,
        )}
    </div>
  );
}
export function DecisionEditor({
  note,
  limit = 2000,
  apply,
  ...target
}: Target & { note: string; limit?: number; apply: (value: string) => void }) {
  return (
    <WritingDialog
      {...target}
      document="Decision note"
      sections={[
        { key: "note", label: "Review rationale", limit, min: 1, value: note },
      ]}
      onApply={(values) => apply(values.note)}
    />
  );
}
