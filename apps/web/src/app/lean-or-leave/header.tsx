import { ArrowLeft, Factory } from "lucide-react";
import Link from "next/link";
export function Header({ children }: { children?: React.ReactNode }) {
  return (
    <header className="ll-header">
      <Link href="/lean-lab" className="back" aria-label="Lean Lab">
        <ArrowLeft size={18} />
        <span>Lean Lab</span>
      </Link>
      <span className="brand">
        <Factory size={21} strokeWidth={2.6} /> Lean or Leave
      </span>
      <div className="tools">{children}</div>
    </header>
  );
}
