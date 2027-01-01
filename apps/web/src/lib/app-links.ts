// Fixed public destinations, independent of the current role, host, query and fragment.
export const publicOrigin = "https://portfolio-research-omega.vercel.app";
export const sharePaths = {
  hub: "/",
  portfolio: "/portfolio/visitor",
  "lf-detail": "/lf-detail",
  "lean-or-leave": "/lean-lab",
  plants: "/?app=blattwerk",
  malatelier: "/?app=malatelier",
} as const;

export type AppId = keyof typeof sharePaths;
