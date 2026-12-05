import { formatNumber } from "@/lib/display";

export function gapSize(gap: string) {
  return formatNumber(String(Math.abs(Number(gap)) * 100)) + " pp";
}
