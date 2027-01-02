import { createElement, useEffect, useState } from "react";
import { getFieldBinding } from "./assistant-field-binding";
import { EditorDialogControl } from "./assistant-dialog-control";
import { chat } from "./assistant-review";
import {
  editorRequest,
  inspectAction,
  matchByLabel,
  matchOption,
  modelEditor,
  stripFieldUnit,
  visibleControl,
  type EditorRequest,
} from "./assistant-actions";
import { flushSync } from "react-dom";
import type { ModelTarget } from "./assistant-model";
import type { ChatChange } from "./assistant-types";
import type { Proposal } from "./assistant-review";
import type { Site } from "./model";
import type { WeekPlan } from "./week-model";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export type Binding = {
  label: string;
  site: Site;
  plan?: WeekPlan;
  context: string;
  target: ModelTarget;
  before: string;
  scope: HTMLElement;
} & ({ node: Control; action?: false } | { node: HTMLElement; action: true });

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
    !visibleControl(node)
  )
    return;
  if (
    node instanceof HTMLInputElement &&
    !["text", "number", "checkbox", "range", "date", "time", "search"].includes(
      node.type,
    )
  )
    return;
  if (node instanceof HTMLSelectElement && node.multiple) return;
  const label = (
    node.getAttribute("aria-label") ||
    Array.from(node.labels?.[0]?.childNodes ?? [])
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent)
      .join(" ")
      .trim() ||
    node.labels?.[0]?.querySelector(":scope > span")?.textContent ||
    node.title
  )
    .trim()
    .replace(/\s+/g, " ");
  if (
    !label ||
    label.length > 160 ||
    /password|token|key secret|email|address|customer|person name|operator name|name or initials|order (id|number)|delete|remove|publish|upload|export|import|proposed|consent/i.test(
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
  // An amount may have a separate unit selector. Keep its unit local and
  // invalidate the proposal if the user switches it before accepting.
  const unit = numeric
    ? (node.dataset.fieldUnit ??
      node
        .closest(".sbi-control")
        ?.querySelector(":scope > span")
        ?.textContent?.trim())
    : undefined;
  const draft = node.closest("[data-process-fields]");
  const fingerprint = JSON.stringify([
    label,
    kind,
    before,
    unit,
    draft?.getAttribute("data-process-fields"),
    // Selecting a different order can discard its nested, unsaved binding.
    draft
      ?.querySelector("[data-process-fields]")
      ?.getAttribute("data-process-fields"),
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
  return { node, label, before, kind, unit, fingerprint };
}

const changed =
  "The selected field has changed or closed. Select it again in the editor.";
function resolve(binding: Binding, raw: string) {
  if (binding.action || !inScope(binding)) throw Error(changed);
  const { node, target } = binding;
  const field = inspect(node);
  if (!field || field.fingerprint !== target.fingerprint) throw Error(changed);
  const text = stripFieldUnit(raw, field.unit);
  if (!text || text.length > 360 || /[\u0000-\u0008\u000b-\u001f]/.test(text))
    throw Error("Enter a value for the selected field.");
  let value = text === "clear" ? "" : text;
  if (node instanceof HTMLInputElement) {
    const error = getFieldBinding(node)?.validate(value);
    if (error) throw Error(error);
  }
  if (node instanceof HTMLSelectElement) {
    const options = Array.from(node.options).filter(
      (o) => !o.matches(":disabled"),
    );
    const empty = options.filter((o) => o.value === "");
    const option = value
      ? matchOption(options, value)
      : empty.length === 1
        ? empty[0]
        : undefined;
    if (!option)
      throw Error("Specify one enabled option by its visible label.");
    return { value: option.value, after: option.label };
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
  if (binding.action) {
    if (
      !inScope(binding) ||
      inspectAction(binding.node)?.fingerprint !== binding.target.fingerprint ||
      p.change.fields[0]?.value !== "press"
    )
      throw Error(changed);
    binding.node.scrollIntoView({ block: "nearest", inline: "nearest" });
    flushSync(() => binding.node.click());
    return;
  }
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

function inScope(binding: Binding) {
  const modal = binding.node.closest("dialog");
  return (
    (modal ?? binding.node.closest(".sb-workspace")) === binding.scope &&
    (modal ? modal.open : !document.querySelector("dialog[open]"))
  );
}

function fieldLabel(raw: string, kind: string) {
  if (kind === "Checkbox") {
    if (/^(yes|ja|true|on|an)$/i.test(raw)) return "yes";
    if (/^(no|nein|false|off|aus)$/i.test(raw)) return "no";
  }
  return /^leeren$/i.test(raw) ? "clear" : raw;
}

type Field = NonNullable<ReturnType<typeof inspect>>;
type Action = NonNullable<ReturnType<typeof inspectAction>>;
export function useEditorControl(
  enabled: boolean,
  site: Site,
  plan: WeekPlan | undefined,
  context: string,
  preview = false,
) {
  const [nextId] = useState(() => {
    let count = 0;
    return () => "control:C" + ++count;
  });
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
      if (event.target.closest("dialog")) return;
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
        (binding.action ? inspectAction(binding.node) : inspect(binding.node))
          ?.fingerprint !== binding.target.fingerprint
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
        "aria-pressed",
        "aria-selected",
        "aria-expanded",
        "aria-label",
        "data-process-fields",
        "data-field-unit",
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
    bind(fieldBinding(field, field.node.closest(".sb-workspace")!));
    return true;
  }
  function fieldBinding(field: Field, scope: HTMLElement): Binding {
    const { label, node, kind, before, fingerprint } = field;
    const safe =
      !node.closest(".sbt-workspace, .ft-dist") &&
      !/absence/i.test(label) &&
      (kind === "Checkbox" ||
        (kind === "Number" && /^-?[\d.,]+$/.test(before)));
    const target: ModelTarget = {
      id: nextId(),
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
    return { node, site, plan, context, target, label, before, scope };
  }
  function direct(scope: HTMLElement, item: Field | Action, value: string) {
    if ("kind" in item) {
      const field = fieldBinding(item, scope);
      const [proposal] = previewControl(field, [
        {
          id: field.target.id,
          fields: [{ key: "value", value: fieldLabel(value, item.kind) }],
          assumption: false,
          reason: "Update this field in the current editor.",
        },
      ]);
      if (!proposal) throw Error("This field already has the requested value.");
      return { field, proposal };
    }
    const { label, node, open, fingerprint } = item;
    const target: ModelTarget = {
      id: nextId(),
      kind: "object",
      field: "control",
      configured: true,
      label: "Editor action",
      current: "Hidden",
      unit: "",
      fingerprint,
      impact: "Only after your confirmation.",
    };
    const field: Binding = {
      node,
      label,
      action: true,
      scope,
      site,
      plan,
      context,
      target,
      before: "Ready",
    };
    const proposal: Proposal = {
      source: target,
      change: {
        id: target.id,
        fields: [{ key: "value", value: "press" }],
        assumption: false,
        reason: "Use the selected control.",
      },
      references: [],
      result: "press",
      resultId: target.id,
      review: {
        id: target.id,
        label,
        before: open === undefined ? "Ready" : open ? "Expanded" : "Collapsed",
        after:
          open === undefined ? "Press button" : open ? "Collapse" : "Expand",
        kind: "edit",
        impact: target.impact,
        reason: "Use this button once in the current editor.",
        action: true,
        assumption: false,
      },
    };
    return { field, proposal };
  }
  function visible(scope: HTMLElement, fields = true) {
    return fields
      ? Array.from(scope.querySelectorAll("input,textarea,select")).flatMap(
          (node) => inspect(node) ?? [],
        )
      : Array.from(
          scope.querySelectorAll<HTMLElement>("button,summary"),
        ).flatMap((node) => inspectAction(node) ?? []);
  }
  function requested(
    scope: HTMLElement,
    request: EditorRequest,
    trial: boolean,
  ) {
    const items: (Field | Action)[] = trial
      ? Array.from(
          scope.querySelectorAll("[data-process-fields] :is(input, select)"),
        ).flatMap((node) => inspect(node) ?? [])
      : visible(scope, request.kind === "set");
    const item = matchByLabel(items, request.label);
    if (
      !item ||
      (request.kind === "set" &&
        request.selectOnly &&
        (!("kind" in item) || item.kind !== "Select")) ||
      (request.kind === "set" &&
        request.checkboxOnly &&
        (!("kind" in item) || item.kind !== "Checkbox"))
    )
      return;
    if (request.kind === "open" && "open" in item && item.open)
      throw Error("This section is already open.");
    return direct(scope, item, request.kind === "set" ? request.value : "");
  }
  const eligible = enabled && modelEditor(context);
  function command(input: string) {
    // Only opt-in trial and order fields accept literal assignments here.
    // Review never presses Apply, schedules an order or controls playback.
    const trial =
      enabled && /^(Processes|Simulate|Plan)(?: \/ |$)/.test(context);
    const request = (eligible || trial) && editorRequest(input);
    if (
      !request ||
      (trial && request.kind !== "set") ||
      document.querySelector("dialog[open]")
    )
      return;
    const scope = document.querySelector<HTMLElement>(".sb-workspace");
    if (!scope) return;
    const match = requested(scope, request, trial);
    if (!match) {
      if (request.kind === "click")
        throw Error(
          "Choose one visible, enabled button by its exact label. Use the editor to submit or remove data.",
        );
      return;
    }
    bind(match.field);
    return match.proposal;
  }
  return {
    active,
    action: active?.action,
    command,
    dialog: eligible
      ? createElement(EditorDialogControl, {
          preview,
          choices: (scope: HTMLElement) => [
            ...visible(scope),
            ...visible(scope, false),
          ],
          request: async (
            scope: HTMLElement,
            node: HTMLElement | undefined,
            text: string,
            ai: boolean,
            signal: AbortSignal,
          ) => {
            const item = node
              ? (inspect(node) ?? inspectAction(node))
              : undefined;
            if (!item || !node || node.closest("dialog") !== scope)
              throw Error(changed);
            if (!ai) return direct(scope, item, text);
            if (!("kind" in item) || preview)
              throw Error("Select an input first.");
            const field = fieldBinding(item, scope);
            const { id, label, kind, unit, impact } = field.target;
            const answer = await chat(
              {
                context: "Selected form field",
                history: [],
                message: text,
                targets: [{ id, label, kind, current: "Hidden", unit, impact }],
              },
              signal,
            );
            if (!answer.changes.length)
              throw Error(answer.questions[0] ?? answer.reply);
            const [proposal] = previewControl(field, answer.changes);
            if (!proposal)
              throw Error("This field already has the requested value.");
            return { field, proposal };
          },
          accept: (field: Binding, p: Proposal) => {
            if (field.site !== site || field.context !== context)
              throw Error(changed);
            applyControl(field, p);
          },
        })
      : null,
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
