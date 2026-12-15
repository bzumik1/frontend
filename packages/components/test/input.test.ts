import { afterEach, describe, expect, it } from "vitest";
import "../src/components/input/global";
import type { HacInput } from "../src/components/input/hac-input";

const mount = async (html: string) => {
  document.body.innerHTML = html;
  const field = document.querySelector("hac-input") as HacInput;
  // Validity is read after a render and can cause one more
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      // eslint-disable-next-line no-await-in-loop
      await field.updateComplete;
    }
  };
  await settle();
  const root = field.shadowRoot!;
  const input = root.querySelector("input")!;
  return { field, root, input, settle };
};

const type = (input: HTMLInputElement, value: string) => {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
};

const supportText = (root: ShadowRoot) =>
  root.querySelector(".support")?.textContent?.trim();

afterEach(() => {
  document.body.innerHTML = "";
});

describe("hac-input", () => {
  // Errors must not show while someone just tabs through a form, and must go
  // away as soon as the value is fixed
  it("shows a failed constraint only after a change, then live", async () => {
    const { root, input, settle } = await mount(
      `<hac-input label="Name" required hint="As on your ID"></hac-input>`
    );
    const field = root.host as HacInput;
    field.translations = { valueMissing: "Enter a name" };

    input.dispatchEvent(new Event("blur"));
    await settle();
    expect(supportText(root)).toBe("As on your ID");
    expect(input.getAttribute("aria-describedby")).toBe("hint");
    expect(input.getAttribute("aria-invalid")).toBe("false");

    type(input, "A");
    type(input, "");
    input.dispatchEvent(new Event("blur"));
    await settle();
    expect(supportText(root)).toBe("Enter a name");
    expect(input.getAttribute("aria-describedby")).toBe("error");
    expect(input.getAttribute("aria-invalid")).toBe("true");

    type(input, "Ada");
    await settle();
    expect(supportText(root)).toBe("As on your ID");
    expect(input.getAttribute("aria-invalid")).toBe("false");
  });

  // `error` is for the parent and wins; setCustomValidity() works like the
  // native method and shows like a failed constraint
  it("picks the error text in order", async () => {
    const { field, root, input, settle } = await mount(
      `<hac-input label="Name" required></hac-input>`
    );
    field.translations = { valueMissing: "Enter a name" };

    field.error = "Already taken";
    await settle();
    expect(supportText(root)).toBe("Already taken");
    expect(field.checkValidity()).toBe(false);

    field.error = "";
    await settle();
    expect(supportText(root)).toBeUndefined();

    // Rendered before the focus, so screen readers read it with the field
    expect(field.reportValidity()).toBe(false);
    expect(supportText(root)).toBe("Enter a name");
    expect(input.getAttribute("aria-describedby")).toBe("error");
    expect(root.activeElement).toBe(input);
    expect(field.validationMessage).toBe("Enter a name");

    field.setCustomValidity("Use letters only");
    await settle();
    expect(supportText(root)).toBe("Use letters only");

    field.error = "Already taken";
    await settle();
    expect(supportText(root)).toBe("Already taken");

    field.error = "";
    field.setCustomValidity("");
    field.value = "Ada";
    await settle();
    expect(supportText(root)).toBeUndefined();
    expect(field.checkValidity()).toBe(true);

    // Checks a value set right before, not the rendered one
    field.value = "";
    expect(field.checkValidity()).toBe(false);
    expect(field.validity?.valueMissing).toBe(true);

    field.setCustomValidity("Use letters only");
    expect(field.validity?.customError).toBe(true);

    // Disabled fields aren't validated
    field.disabled = true;
    await settle();
    expect(field.checkValidity()).toBe(true);
  });

  // Password managers and browser autofill can write the value without an
  // input event. A value set by code that isn't rendered yet must not be
  // taken for one.
  it("picks up autofill, but not text a new value replaces", async () => {
    const { field, input, settle } = await mount(
      `<hac-input label="Username"></hac-input>`
    );
    const events: string[] = [];
    field.addEventListener("input", () => events.push(field.value));

    input.value = "ada";
    input.dispatchEvent(
      new FocusEvent("focusin", { bubbles: true, composed: true })
    );
    expect(field.value).toBe("ada");
    expect(events).toEqual(["ada"]);

    type(input, "ada l");
    field.value = "";
    input.dispatchEvent(
      new FocusEvent("focusin", { bubbles: true, composed: true })
    );
    await settle();
    expect(field.value).toBe("");
    expect(input.value).toBe("");
  });

  // The browser drops values a type can't hold. Taking them over must not look
  // like autofill, which sends an input event.
  it("takes over a value the browser sanitized", async () => {
    const { field, input, settle } = await mount(
      `<hac-input label="Temperature" type="number" value="warm" with-clear></hac-input>`
    );
    const events: string[] = [];
    field.addEventListener("input", () => events.push(field.value));
    await settle();
    expect(input.value).toBe("");
    expect(field.value).toBe("");
    expect(field.shadowRoot!.querySelector('[part="clear-button"]')).toBeNull();

    input.dispatchEvent(
      new FocusEvent("focusin", { bubbles: true, composed: true })
    );
    expect(events).toEqual([]);
  });

  it("names and describes the input", async () => {
    const { field, root, input, settle } = await mount(
      `<hac-input
        label="Entity ID"
        hint="Automations that use the old ID stop working."
        input-prefix="light."
        description="The ID is used in automations."
      ></hac-input>`
    );
    const label = root.querySelector("label")!;
    expect(label.htmlFor).toBe(input.id);
    expect(label.textContent?.trim()).toBe("Entity ID");
    expect(root.querySelector('[part="optional"]')?.textContent).toBe(
      "Optional"
    );
    expect(
      root.querySelector("hac-info-button")?.getAttribute("accessible-label")
    ).toBe("More info, Entity ID");
    expect(input.getAttribute("aria-describedby")).toBe(
      "hint prefix description"
    );
    expect(root.getElementById("description")?.textContent?.trim()).toBe(
      "The ID is used in automations."
    );

    // Without a visible label, the label still names the input and the
    // description still describes it
    field.hideLabel = true;
    field.required = true;
    await settle();
    expect(root.querySelector(".label-row")?.classList).toContain(
      "screen-reader-only"
    );
    expect(root.querySelector("hac-info-button")).toBeNull();
    expect(root.querySelector('[part="optional"]')).toBeNull();
    expect(input.placeholder).toBe("Entity ID");
    expect(root.getElementById("description")?.closest("[hidden]")).not.toBe(
      null
    );
    expect(input.getAttribute("aria-describedby")).toBe(
      "hint prefix description"
    );
  });

  it("clears the value and shows the password", async () => {
    const { field, root, input, settle } = await mount(
      `<hac-input label="Password" type="password" value="secret" with-clear password-toggle></hac-input>`
    );
    const events: string[] = [];
    for (const name of ["hac-input-clear", "input", "change"]) {
      field.addEventListener(name, () => events.push(name));
    }

    const toggle = root.querySelector<HTMLButtonElement>(
      '[part="password-toggle-button"]'
    )!;
    expect(toggle.getAttribute("aria-label")).toBe("Show password");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    toggle.click();
    await settle();
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(input.type).toBe("text");

    const clear = root.querySelector<HTMLButtonElement>(
      '[part="clear-button"]'
    )!;
    expect(clear.getAttribute("aria-label")).toBe("Clear");
    clear.click();
    await settle();
    expect(field.value).toBe("");
    expect(input.value).toBe("");
    expect(events).toEqual(["hac-input-clear", "input", "change"]);
    expect(root.querySelector('[part="clear-button"]')).toBeNull();
    expect(root.activeElement).toBe(input);

    // A form reset goes back to the value attribute
    field.formResetCallback();
    await settle();
    expect(field.value).toBe("secret");
  });
});
