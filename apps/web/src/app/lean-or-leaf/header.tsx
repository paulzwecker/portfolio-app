import { ArrowLeft, Leaf } from "lucide-react";
import Link from "next/link";
export function Header({ children }: { children?: React.ReactNode }) {
  return (
    <header className="leafhead">
      <Link href="/" className="back" aria-label="Alle Apps">
        <ArrowLeft size={18} />
        <span>Alle Apps</span>
      </Link>
      <Link href="/lean-or-leaf" className="mark">
        <span>
          <Leaf size={21} />
        </span>{" "}
        Lean or Leaf
      </Link>
      <div className="tools">{children}</div>
    </header>
  );
}
