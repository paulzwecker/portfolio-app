import type { Metadata } from "next";
import { publicOrigin, sharePaths, type AppId } from "./app-links";

const imageAlt = {
  hub: "Personal Universe. A ringed planet above a mountain observatory at dusk.",
  portfolio: "Portfolio Research. City lights reflected in a river at dusk.",
  "lf-detail":
    "LF Detail. Ein Sportwagen auf einer Küstenstraße bei Sonnenuntergang.",
  "lean-or-leave": "Lean Lab. A factory lit up against the mountains.",
  malatelier: "Malatelier. Rote Chilis auf rosa Leinwand.",
  plants:
    "Blattwerk. Ein Gewächshaus im Mondlicht hinter großen grünen Blättern.",
};

export function appIcons(id: AppId): Metadata["icons"] {
  const base = "/brand/" + id;
  return {
    icon: [
      { url: base + "/icon.png", sizes: "48x48", type: "image/png" },
      ...(id === "malatelier"
        ? []
        : [{ url: base + "/icon.svg", sizes: "any", type: "image/svg+xml" }]),
    ],
    apple: {
      url: base + "/apple-touch-icon.png",
      sizes: "180x180",
      type: "image/png",
    },
  };
}

type PublicPath =
  | (typeof sharePaths)[AppId]
  | "/lean-or-leave/demo"
  | "/lean-lab/factory-twin"
  | "/lean-lab/factory-twin/plant";

export function shareTags(
  id: AppId,
  title: string,
  description: string,
  path: PublicPath = sharePaths[id],
): Metadata {
  const url = publicOrigin + path;
  const image = {
    url: publicOrigin + "/brand/" + id + "/share.jpg",
    width: 1200,
    height: 630,
    type: "image/jpeg",
    alt:
      id === "lean-or-leave" && path !== sharePaths[id]
        ? "Factory Twin. A factory lit up against the mountains."
        : imageAlt[id],
  };
  return {
    icons: appIcons(id),
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "Personal Universe",
      locale:
        id === "hub" || id === "portfolio" || id === "lean-or-leave"
          ? "en_US"
          : "de_DE",
      url,
      title,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export function linkPreview(
  id: AppId,
  title: string,
  description: string,
  path?: PublicPath,
): Metadata {
  return { title, description, ...shareTags(id, title, description, path) };
}

export const plantPreview: Metadata = {
  ...linkPreview(
    "plants",
    "Blattwerk · Pflegekalender für Zimmerpflanzen",
    "Wann ist die nächste Pflanze durstig? Blattwerk erinnert an Gießen und Düngen und zeigt im Fototagebuch, wie die Pflanzen wachsen.",
  ),
  robots: { index: false, follow: false },
};

export const malatelierPreview: Metadata = {
  ...linkPreview(
    "malatelier",
    "Malatelier · Zeichenhilfe",
    "Eigene Fotos und Acryl-Stillleben auf eine Leinwand übertragen.",
  ),
  robots: { index: false, follow: false },
};
