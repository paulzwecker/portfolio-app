import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, Copy, FilePlus2, Workflow, X } from "lucide-react";
import type { Site } from "./model";
import { startProduct, type ProductStarter } from "./product-starter";
import { weekRoutes } from "./week-routes";
import { workflowProduct } from "./werk-process";
import "./product-starter-dialog.css";

const starters = [
  { id: "prepreg", label: "Prepreg example", icon: Workflow },
  { id: "copy", label: "Copy a product", icon: Copy },
  { id: "blank", label: "Blank canvas", icon: FilePlus2 },
] as const;

export function ProductStarterDialog({
  site,
  onCreate,
  onClose,
}: {
  site: Site;
  onCreate: (site: Site, productId: string, modelId: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const productName = useRef<HTMLInputElement>(null);
  const title = useId();
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    productName.current?.focus();
    return () => node.close();
  }, []);
  const routes = useMemo(() => weekRoutes(site).routes, [site]);
  const [kind, pick] = useState<ProductStarter["kind"]>(
    routes.length ? "prepreg" : site.products.length ? "copy" : "blank",
  );
  const [name, rename] = useState("");
  const [base, selectProduct] = useState("");
  const [choice, selectRoute] = useState("");
  const [error, warn] = useState("");
  const products =
    kind === "prepreg"
      ? site.products.filter((p) =>
          routes.some((r) => r.upper.product.id === p.id),
        )
      : site.products;
  const productId = (products.find((p) => p.id === base) ?? products[0])?.id;
  const choices: { id: string; label: string; starter: ProductStarter }[] = [];
  if (kind === "copy") {
    for (const w of site.workflows ?? []) {
      if (workflowProduct(w, routes) !== productId) continue;
      choices.push({
        id: "model:" + w.id,
        label: "Model · " + w.name,
        starter: { kind, productId, modelId: w.id },
      });
    }
  }
  if (kind !== "blank") {
    for (const route of routes) {
      if (route.upper.product.id !== productId) continue;
      choices.push({
        id: route.id,
        label: [route.upper.mixer, route.upper.film, route.tape, route.slitter]
          .map((a) => a.name)
          .join(" → "),
        starter: { kind, productId, routeId: route.id },
      });
    }
  }
  if (kind === "copy")
    choices.push({
      id: "steps",
      label: "Product operations only",
      starter: { kind, productId },
    });
  const selected = choices.find((c) => c.id === choice) ?? choices[0];
  return (
    <dialog
      ref={dialog}
      className="product-starter"
      aria-labelledby={title}
      onCancel={onClose}
    >
      <form
        onChange={() => warn("")}
        onSubmit={(event) => {
          event.preventDefault();
          if (kind !== "blank" && !selected) return;
          const result = startProduct(
            site,
            name,
            kind === "blank" ? { kind } : selected.starter,
          );
          if (typeof result === "string") warn(result);
          else onCreate(result.site, result.productId, result.modelId);
        }}
      >
        <header>
          <h2 id={title}>New product</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <label>
          Product name
          <input
            required
            ref={productName}
            value={name}
            onChange={(e) => rename(e.target.value)}
            maxLength={120}
            placeholder="e.g. Vega · Carbon"
          />
        </label>
        <fieldset>
          <legend>Start with</legend>
          <div className="product-starter-options">
            {starters.map(({ id, label, icon: Icon }) => (
              <label key={id}>
                <input
                  type="radio"
                  name="starter"
                  checked={kind === id}
                  disabled={
                    id === "prepreg"
                      ? !routes.length
                      : id === "copy" && !site.products.length
                  }
                  onChange={() => {
                    pick(id);
                    selectRoute("");
                  }}
                />
                <Icon size={18} aria-hidden="true" />
                {label}
              </label>
            ))}
          </div>
          <p aria-live="polite">
            {kind === "blank"
              ? "Add equipment, tasks and connections from the library."
              : kind === "prepreg"
                ? "Follow one batch from receiving and lab release through mixing, both films, tape and slitting to shipping."
                : choices.length === 1
                  ? "Reuse the product’s operations and flows. Your canvas starts with the operations."
                  : "Reuse a product’s operations and flows. Choose an existing model or a route for the first run."}
          </p>
        </fieldset>
        {kind !== "blank" && (
          <>
            <div className="product-starter-source">
              <label>
                Base product
                <select
                  value={productId}
                  onChange={(e) => {
                    selectProduct(e.target.value);
                    selectRoute("");
                  }}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Route for the first run
                <select
                  disabled={choices.length < 2}
                  value={selected?.id ?? ""}
                  onChange={(e) => selectRoute(e.target.value)}
                >
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p>
              {site.recipeVersion === 6
                ? "Materials, mixer recipes and film recipes stay shared. "
                : "Materials stay shared. "}
              Copied settings are for simulation. Verify equipment
              qualifications before production.
            </p>
          </>
        )}
        {!routes.length && (
          <p>The prepreg example needs a complete mixer-to-slitter route.</p>
        )}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={kind !== "blank" && !selected}>
            Create product <ArrowRight size={16} />
          </button>
        </footer>
      </form>
    </dialog>
  );
}
