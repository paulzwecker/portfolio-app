import { describe, expect, it, vi } from "vitest";
import { getFieldBinding, registerField } from "./assistant-field-binding";
import { fieldEditor } from "./fields";

describe("Reviewed Field values", () => {
  it("uses the same validation for preview and saving a name", () => {
    const saveText = vi.fn();
    const editor = fieldEditor({
      label: "Name",
      value: "R1",
      taken: ["R2"],
      saveText,
    });
    expect(editor.kind).toBe("Text");
    for (const value of ["  ", " R2 ", "x".repeat(61)]) {
      const error = editor.validate(value);
      expect(error).toBeTruthy();
      expect(() => editor.commit(value)).toThrow(error);
    }
    expect(editor.validate(" R3 ")).toBeUndefined();
    editor.commit(" R1 ");
    expect(saveText).not.toHaveBeenCalled();
    editor.commit(" R3 ");
    expect(saveText).toHaveBeenCalledExactlyOnceWith("R3");
  });

  it("honours decimal commas, range and integer constraints and mixed selections", () => {
    const save = vi.fn();
    const props = { label: "Temperature", value: 2, min: -10, max: 10, save };
    const editor = fieldEditor(props);
    expect(editor.kind).toBe("Number");
    for (const value of ["", "2.555", "-10.01", "10.01", "x", "0".repeat(13)])
      expect(() => editor.commit(value)).toThrow();
    expect(
      fieldEditor({ ...props, integer: true }).validate("1,2"),
    ).toBeTruthy();
    expect(editor.validate("-1,25")).toBeUndefined();
    editor.commit("2.00");
    expect(save).not.toHaveBeenCalled();
    editor.commit("-1,25");
    expect(save).toHaveBeenCalledExactlyOnceWith(-1.25);
    const mixed = fieldEditor({ ...props, mixed: true });
    expect(mixed.validate("")).toBeTruthy();
    mixed.commit("2");
    expect(save).toHaveBeenLastCalledWith(2);
  });

  it("drops detached bindings and never calls stale save callbacks after replacement", () => {
    const input = {} as HTMLInputElement;
    const saveText = vi.fn();
    const props = { label: "Name", value: "Mixer", saveText };
    const detach = registerField(input, fieldEditor(props));
    const first = getFieldBinding(input)!;
    const cleanup = registerField(
      input,
      fieldEditor({ ...props, taken: ["Reserved"] }),
    );
    detach?.();
    expect(() => first.commit("New name")).toThrow("field changed");
    const current = getFieldBinding(input)!;
    expect(current.validate("Reserved")).toBe("This name is taken.");
    cleanup?.();
    expect(getFieldBinding(input)).toBeUndefined();
    expect(() => current.commit("New name")).toThrow("field changed");
    expect(saveText).not.toHaveBeenCalled();
  });
});
