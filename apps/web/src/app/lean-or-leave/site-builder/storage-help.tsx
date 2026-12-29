import { useId, useState, type ReactNode } from "react";
import { Info } from "lucide-react";

export function StorageHelp({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, show] = useState(false);
  const id = useId();
  return (
    <div className="srk-help">
      <div>
        {label}
        <button
          type="button"
          aria-label={"About " + label}
          aria-controls={id}
          aria-expanded={open}
          onClick={() => show(!open)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && open) {
              e.preventDefault();
              e.stopPropagation();
              show(false);
            }
          }}
        >
          <Info size={15} />
        </button>
      </div>
      <p id={id} hidden={!open}>
        {children}
      </p>
    </div>
  );
}
