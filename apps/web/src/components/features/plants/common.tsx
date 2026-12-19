import Image from "next/image";
import { useEffect, useRef, type ReactNode } from "react";
import { AlertCircle, Droplet, Leaf, Sprout, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Analysis, Kind, Plant } from "./types";
import { status } from "./plan";

export function Sheet({
  title,
  children,
  close,
  error,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  error?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      el.close();
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <dialog
      aria-label={title}
      className="bw-sheet"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-card px-5 py-3">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        <Button
          type="button"
          aria-label="Schließen"
          size="icon"
          variant="ghost"
          onClick={close}
        >
          <X />
        </Button>
      </header>
      {children}
      {error && (
        <div
          role="alert"
          className="sticky bottom-0 bg-card p-4 text-sm text-negative"
        >
          {error}
        </div>
      )}
    </dialog>
  );
}

export function TaskIcon({ kind }: { kind: Kind }) {
  return (
    <span className={"bw-icon " + kind}>
      {kind === "water" ? <Droplet size={18} /> : <Sprout size={18} />}
    </span>
  );
}

export function PlantImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className: string;
}) {
  return (
    <Image
      alt={alt}
      src={src}
      width={1100}
      height={1100}
      unoptimized
      className={className}
    />
  );
}

export function Thumb({ plant }: { plant: Plant }) {
  const image = plant.photos.at(-1)?.image;
  return image ? (
    <PlantImage
      src={image}
      alt=""
      className="size-12 shrink-0 rounded-2xl object-cover"
    />
  ) : (
    <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent text-accent-foreground">
      <Leaf size={22} />
    </span>
  );
}

const concerns = {
  none: "Keine Auffälligkeit erkennbar",
  watch: "Im Blick behalten",
  urgent: "Zeitnah prüfen",
  unclear: "Bild nicht eindeutig",
};
export function Warning({ plant }: { plant: Plant }) {
  const level = status(plant);
  return level === "watch" || level === "urgent" ? (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
      <AlertCircle size={14} />
      {concerns[level]}
    </span>
  ) : null;
}
export function Assessment({ analysis: a }: { analysis: Analysis }) {
  const confidence = {
    low: "unsicher",
    medium: "möglich",
    high: "wahrscheinlich",
  }[a.confidence];
  return (
    <div className="space-y-2 rounded-2xl bg-muted p-4 text-sm leading-relaxed">
      <h3 className="font-semibold">
        {a.species ? `${a.species} · ${confidence}` : "Art nicht bestimmt"}
      </h3>
      <p>
        <strong
          className={
            a.concern === "urgent" || a.concern === "watch"
              ? "text-warning"
              : "text-primary"
          }
        >
          {concerns[a.concern]}.
        </strong>{" "}
        {a.observation}
      </p>
      <p>{a.action}</p>
      <p className="text-xs text-muted-foreground">
        Das Foto liefert Hinweise. Eine sichere Diagnose ist damit nicht
        möglich.
      </p>
    </div>
  );
}
