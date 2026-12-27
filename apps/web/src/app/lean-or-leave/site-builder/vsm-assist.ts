import { isMachine, type Product, type Site } from "./model";
import { workflowProduct } from "./werk-process";
import { weekRoutes } from "./week-routes";

export type VsmContext = {
  product?: string;
  locations: string[];
  labs: string[];
  materials: string[];
  equipment: string[];
  processes: string[];
};
export const emptyVsmContext: VsmContext = {
  locations: [],
  labs: [],
  materials: [],
  equipment: [],
  processes: [],
};

function names(items: { name: string }[]) {
  // Truncating a name can point to a different master record. Ambiguous
  // names are still resolved against the complete site during review.
  return [
    ...new Set(
      items.map((a) => a.name).filter((n) => n.trim() && n.length <= 120),
    ),
  ].slice(0, 60);
}

// Only the labels visible in the opt-in preview. Never stringify a plant,
// staff list, inventory, workflow graph or a customer's order for the model.
export function vsmContext(site: Site, product?: Product): VsmContext {
  const machines = new Set(product?.steps.flatMap((s) => s.machines));
  const materials = new Set(
    product?.steps.flatMap((s) => [
      s.outputMaterialId,
      ...s.inputs.map((i) => i.materialId),
    ]),
  );
  const routes = product ? weekRoutes(site).routes : [];
  const workflows = (site.workflows ?? []).filter(
    (w) => !product || workflowProduct(w, routes) === product.id,
  );
  return {
    ...(product && product.name.length <= 120 && { product: product.name }),
    locations: names(
      site.assets.filter(
        (a) => !isMachine(a) && a.kind !== "wall" && a.kind !== "road",
      ),
    ),
    labs: names(site.assets.filter((a) => a.kind === "lab")),
    materials: names(
      (site.materials ?? []).filter((m) => !product || materials.has(m.id)),
    ),
    equipment: names(
      site.assets.filter(
        (a) => isMachine(a) && (!product || machines.has(a.id)),
      ),
    ),
    processes: names([
      ...(site.processComponents ?? []),
      ...workflows,
      ...workflows.flatMap((w) => w.graph.groups),
    ]),
  };
}

const imageLimit = 2_800_000;
export async function prepareVsmImage(file: File): Promise<string> {
  if (file.size > 12 * 1024 * 1024)
    throw Error("Choose a map image under 12 MB.");
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const magic = String.fromCharCode(...bytes);
  if (!(
    ["image/jpeg", "image/png", "image/webp"].includes(file.type) &&
    (magic.startsWith("\xff\xd8\xff") ||
      magic.startsWith("\x89PNG\r\n\x1a\n") ||
      (magic.startsWith("RIFF") && magic.endsWith("WEBP")))
  ))
    throw Error("Choose a PNG, JPEG or WebP map image.");
  // Render the visible pixels once, discarding the original filename, EXIF,
  // GPS data and any embedded attachments. Preview exactly what is sent.
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw Error(
      "Could not read the image. Choose a different map or paste your notes.",
    );
  }
  try {
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx)
      throw Error("Image preview is unavailable. Use process notes instead.");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.94, 0.85, 0.74]) {
      const image = canvas.toDataURL("image/jpeg", quality);
      if (
        image.startsWith("data:image/jpeg;base64,") &&
        image.length <= imageLimit
      )
        return image;
    }
    throw Error("Crop to one process and try again. The image is too large.");
  } finally {
    bitmap.close();
  }
}

type Source = {
  notes: string;
  image?: string;
  context: VsmContext;
  previous?: string;
};
const failures: Record<number, string> = {
  401: "Sign in as the plant owner to draft with AI.",
  403: "Only the plant owner can draft with AI.",
  404: "AI drafting is unavailable on this version of the service. You can paste a draft instead.",
  413: "Choose a smaller map or shorten your notes.",
  422: "Check the image, notes and selected plant names before trying again.",
  429: "A draft is still running. Wait for it to finish before sending another request.",
  503: "AI drafting is unavailable in this workspace. You can paste a draft instead.",
};
export async function requestVsm(
  { notes, image, context, previous }: Source,
  signal: AbortSignal,
) {
  let response: Response;
  try {
    response = await fetch("/api/lean-or-leave/vsm/draft", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes, image, context, previous }),
      cache: "no-store",
      redirect: "error",
      signal,
    });
  } catch {
    throw Error(
      "The draft service could not be reached. Check the connection and try again.",
    );
  }
  if (!response.ok)
    throw Error(
      failures[response.status] ??
        "The draft could not be completed. Try a smaller section of the map.",
    );
  const value: unknown = await response.json().catch(() => null);
  if (
    !value ||
    typeof value !== "object" ||
    !("draft" in value) ||
    !value.draft ||
    typeof value.draft !== "object"
  )
    throw Error("No usable draft came back. Check the source and try again.");
  const formatted = JSON.stringify(value.draft, null, 2);
  return formatted.length <= 100000 ? formatted : JSON.stringify(value.draft);
}
