import { ArrowLeft, Factory } from "lucide-react";
import Link from "next/link";
export function Header({ children }: { children?: React.ReactNode }) {
  return (
    <header className="ll-header">
      <Link href="/" className="back" aria-label="Alle Apps">
        <ArrowLeft size={18} />
        <span>Alle Apps</span>
      </Link>
      <Link href="/lean-or-leave" className="brand">
        <Factory size={21} strokeWidth={2.6} /> Lean or Leave
      </Link>
      <div className="tools">{children}</div>
    </header>
  );
}
