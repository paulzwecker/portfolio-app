export function Choice({
  label,
  value,
  save,
  options,
  empty,
}: {
  label: string;
  value?: string;
  save: (v: string) => void;
  options: { id: string; name: string }[];
  empty?: string;
}) {
  return (
    <label>
      {label}
      <select value={value ?? ""} onChange={(e) => save(e.target.value)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {value && !options.some((o) => o.id === value) && (
          <option value={value}>Missing · {value}</option>
        )}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}
