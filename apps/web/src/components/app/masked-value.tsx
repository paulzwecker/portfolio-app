// No sensitive value, length, currency or sign is needed to render this.
export function MaskedValue({ label = "Private amount" }: { label?: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      data-masked=""
      className="inline-block select-none whitespace-nowrap align-baseline text-current"
    >
      <span
        aria-hidden="true"
        className="inline-block tracking-tight opacity-75 blur-[4px] print:invisible"
      >
        ••• •••,••
      </span>
    </span>
  );
}
