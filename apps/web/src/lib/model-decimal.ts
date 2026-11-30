// Move the point in the string so untouched 18-place workbook values stay exact.
export function shiftDecimal(input: string, places: number): string {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(input);
  if (!match || !(match[2] || match[3])) return input;
  const digits = match[2] + (match[3] ?? "");
  const point = match[2].length + Number(match[4] ?? 0) + places;
  if (Math.abs(point) > 256) return input;
  const integer = (
    point <= 0 ? "0" : digits.slice(0, point).padEnd(point, "0")
  ).replace(/^0+(?=\d)/, "");
  const fraction = (
    (point < 0 ? "0".repeat(-point) : "") + digits.slice(Math.max(0, point))
  ).replace(/0+$/, "");
  return (
    (match[1] === "-" && (integer !== "0" || fraction) ? "-" : "") +
    integer +
    (fraction ? "." + fraction : "")
  );
}

export function sameDecimal(left: string | null, right: string | null) {
  if (left === null || right === null) return left === right;
  return shiftDecimal(left, 0) === shiftDecimal(right, 0);
}
