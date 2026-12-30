import { useEffect, useRef, useState } from "react";
import { getFieldBinding } from "./assistant-field-binding";
import { flushSync } from "react-dom";
import type { ModelTarget } from "./assistant-model";
import type { ChatChange } from "./assistant-types";
import type { Proposal } from "./assistant-review";
import type { Site } from "./model";
import type { WeekPlan } from "./week-model";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Binding = {
  node: Control;
  label: string;
  site: Site;
  plan?: WeekPlan;
  context: string;
  target: ModelTarget;
  before: string;
};

// The user picks a specific, visible input. The assistant never provides a
// selector, an event name, an option id or a submit action. Keep free text,
// option labels and the actual field label local to the review.
function inspect(node: EventTarget | null) {
  if (
    !(
      node instanceof HTMLInputElement ||
      node instanceof HTMLSelectElement ||
      node instanceof HTMLTextAreaElement
    ) ||
    !node.closest(".sb-workspace") ||
    node.closest(
      "dialog, [role=dialog], [inert], [hidden], [aria-hidden=true], .twin-form, .sb-proposed, .sbt-workspace, .fta, [role=search]",
    ) ||
    node.matches(
      ":disabled, [readonly], [aria-disabled=true], [aria-invalid=true]",
    ) ||
    !node.getClientRects().length ||
    getComputedStyle(node).visibility !== "visible"
  )
    return;
  if (
    node instanceof HTMLInputElement &&
    !["text", "number", "checkbox", "range", "date"].includes(node.type)
  )
    return;
  if (node instanceof HTMLSelectElement && node.multiple) return;
  const label = (
    node.getAttribute("aria-label") ||
    Array.from(node.labels?.[0]?.childNodes ?? [])
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent)
      .join(" ") ||
    node.title
  )
    .trim()
    .replace(/\s+/g, " ");
  if (
    !label ||
    label.length > 160 ||
    /search|filter|password|token|key secret|email|address|customer|person name|operator name|order (id|number)|delete|remove|publish|upload|export|import|preview|proposed|consent/i.test(
      label,
    )
  )
    return;
  const select = node instanceof HTMLSelectElement;
  const check = node instanceof HTMLInputElement && node.type === "checkbox";
  const numeric =
    !select &&
    !check &&
    (["number", "range"].includes(node.type) ||
      ["numeric", "decimal"].includes(node.inputMode));
  const before = select
    ? (node.selectedOptions[0]?.label ?? "")
    : check
      ? node.checked
        ? "yes"
        : "no"
      : node.value;
  if (before.length > 360) return;
  const kind = select
    ? "Select"
    : check
      ? "Checkbox"
      : numeric
        ? "Number"
        : "Text";
  const fingerprint = JSON.stringify([
    label,
    kind,
    before,
    node.value,
    select
      ? Array.from(node.options, (o) => [
          o.value,
          o.label,
          o.matches(":disabled"),
        ])
      : [
          node.getAttribute("min"),
          node.getAttribute("max"),
          node.getAttribute("step"),
        ],
  ]);
  return { node, label, before, kind, fingerprint };
}

const changed =
  "The selected field has changed or closed. Select it again in the editor.";
function resolve(binding: Binding, raw: string) {
  const { node, target } = binding;
  const field = inspect(node);
  if (!field || field.fingerprint !== target.fingerprint) throw Error(changed);
  const text = raw.trim();
  if (!text || text.length > 360 || /[\u0000-\u0008\u000b-\u001f]/.test(text))
    throw Error("Enter a value for the selected field.");
  let value = text === "clear" ? "" : text;
  if (node instanceof HTMLInputElement) {
    const error = getFieldBinding(node)?.validate(value);
    if (error) throw Error(error);
  }
  if (node instanceof HTMLSelectElement) {
    const matches = Array.from(node.options).filter(
      (o) =>
        !o.matches(":disabled") &&
        (value
          ? o.label.trim().toLowerCase() === value.toLowerCase()
          : o.value === ""),
    );
    if (matches.length !== 1)
      throw Error("Specify one enabled option by its exact label.");
    return { value: matches[0].value, after: matches[0].label };
  }
  if (field.kind === "Checkbox") {
    if (!["yes", "no"].includes(text))
      throw Error("Use yes or no for a checkbox.");
  } else {
    if (value && field.kind === "Number") {
      value = value.replace(",", ".");
      if (
        !/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ||
        !Number.isFinite(Number(value))
      )
        throw Error("Enter a number for this field.");
    }
    const test = node.cloneNode() as HTMLInputElement | HTMLTextAreaElement;
    test.value = value;
    if (
      !test.validity.valid ||
      (test.maxLength >= 0 && value.length > test.maxLength) ||
      test.value !== value
    )
      throw Error("Check the range, length and format in the editor.");
  }
  return { value, after: value };
}

export function previewControl(
  binding: Binding | undefined,
  changes: ChatChange[],
): Proposal[] {
  const [change] = changes;
  if (
    !binding ||
    changes.length !== 1 ||
    binding.target.id !== change.id ||
    !("fields" in change) ||
    change.assumption ||
    change.fields.length !== 1 ||
    change.fields[0].key !== "value"
  )
    throw Error(changed);
  const { after } = resolve(binding, change.fields[0].value);
  if (after === binding.before) return [];
  return [
    {
      source: binding.target,
      change,
      references: [],
      result: after,
      resultId: change.id,
      review: {
        id: change.id,
        label: binding.label,
        before: binding.before || "Empty",
        after: after || "Empty",
        kind: "edit",
        impact:
          "Uses this field’s normal editor. Complete any remaining validation or Save step there.",
        reason: change.reason,
        assumption: false,
      },
    },
  ];
}

export function applyControl(binding: Binding | undefined, p: Proposal) {
  if (!binding || p.source !== binding.target || !("fields" in p.change))
    throw Error(changed);
  const { node } = binding;
  const { value, after } = resolve(binding, p.change.fields[0].value);
  if (after !== p.result) throw Error(changed);
  // Reuse the native control's own React input, validation and blur path. A
  // form that normally requires Save remains a draft until the user saves.
  const editor =
    node instanceof HTMLInputElement ? getFieldBinding(node) : undefined;
  if (editor) flushSync(() => editor.commit(value));
  else if (node instanceof HTMLInputElement && node.type === "checkbox") {
    if (node.checked !== (value === "yes")) flushSync(() => node.click());
  } else {
    const select = node instanceof HTMLSelectElement;
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(node),
      "value",
    )?.set;
    if (!setter) throw Error(changed);
    node.focus({ preventScroll: true });
    flushSync(() => {
      setter.call(node, value);
      node.dispatchEvent(
        new Event(select ? "change" : "input", { bubbles: true }),
      );
    });
    flushSync(() => node.blur());
  }
  if (
    node.isConnected &&
    (node.matches("[aria-invalid=true]") ||
      (node instanceof HTMLInputElement && node.type === "checkbox"
        ? node.checked !== (value === "yes")
        : node.value !== value &&
          !(value && node.value && Number(node.value) === Number(value))))
  )
    throw Error(
      "The editor did not retain this value. Check the field and its limits.",
    );
}

export function useEditorControl(
  enabled: boolean,
  site: Site,
  plan: WeekPlan | undefined,
  context: string,
) {
  const counter = useRef(0);
  const [candidate, offer] = useState<{
    node: Control;
    label: string;
    context: string;
  }>();
  const [binding, bind] = useState<Binding>();
  const active =
    binding?.context === context &&
    binding.site === site &&
    binding.plan === plan
      ? binding
      : undefined;
  useEffect(() => {
    if (!enabled) return;
    const focus = (event: Event) => {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest(".sb-workspace")
      )
        return;
      const field = inspect(event.target);
      offer(
        field ? { node: field.node, label: field.label, context } : undefined,
      );
    };
    document.addEventListener("focusin", focus);
    return () => document.removeEventListener("focusin", focus);
  }, [enabled, context]);
  useEffect(() => {
    if (!binding) return;
    const check = () => {
      if (
        !active ||
        inspect(binding.node)?.fingerprint !== binding.target.fingerprint
      )
        bind(undefined);
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(binding.node.closest(".sb-workspace") ?? binding.node, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "hidden",
        "disabled",
        "open",
        "aria-hidden",
        "readonly",
      ],
    });
    const node = binding.node;
    node.addEventListener("input", check);
    node.addEventListener("change", check);
    node.setAttribute("data-assistant-field", "true");
    return () => {
      node.removeAttribute("data-assistant-field");
      observer.disconnect();
      node.removeEventListener("input", check);
      node.removeEventListener("change", check);
    };
  }, [binding, active]);
  function attach() {
    const field = inspect(candidate?.node ?? null);
    if (
      !field ||
      candidate?.context !== context ||
      candidate.label !== field.label
    ) {
      offer(undefined);
      return false;
    }
    const { label, node, kind, before, fingerprint } = field;
    const safe =
      kind === "Checkbox" || (kind === "Number" && /^-?[\d.,]+$/.test(before));
    const target: ModelTarget = {
      id: "control:C" + ++counter.current,
      kind: "object",
      field: "control",
      configured: true,
      label: "Selected field",
      current: safe ? before : "Hidden",
      unit: "",
      fingerprint,
      impact:
        kind +
        " · Explicitly selected in this editor. Use the requested value only. " +
        (kind === "Select" ? "Use the visible option label." : ""),
    };
    bind({ node, site, plan, context, target, label, before });
    return true;
  }
  return {
    active,
    attach,
    clear: () => {
      bind(undefined);
      offer(undefined);
    },
    label:
      active?.label ??
      (candidate?.context === context ? candidate.label : undefined),
  };
}
