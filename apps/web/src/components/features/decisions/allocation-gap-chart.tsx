import { formatNumber } from "@/lib/display";

export function gapSize(gap: string) {
  return formatNumber(String(Math.abs(Number(gap)) * 100)) + " pp";
}

export function gapDirection(gap: string) {
  if (Number(gap) === 0) return "At target";
  return Number(gap) > 0 ? "Below target" : "Above target";
}
