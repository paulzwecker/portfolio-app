export type FieldBinding = {
  kind: "Text" | "Number";
  validate(value: string): string | undefined;
  commit(value: string): void;
};

// Only the currently mounted input can resolve the editor. No values, limits
// or lists of reserved names are written to the DOM or the chat catalogue.
const bindings = new WeakMap<HTMLInputElement, FieldBinding>();

export function getFieldBinding(input: HTMLInputElement) {
  return bindings.get(input);
}

export function registerField(
  input: HTMLInputElement | null,
  editor: FieldBinding,
) {
  if (!input) return;
  const binding: FieldBinding = {
    ...editor,
    commit(value) {
      if (bindings.get(input) !== binding)
        throw Error("The field changed. Select it again in the editor.");
      editor.commit(value);
    },
  };
  bindings.set(input, binding);
  return () => {
    if (bindings.get(input) === binding) bindings.delete(input);
  };
}
