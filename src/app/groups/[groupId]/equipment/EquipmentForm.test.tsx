import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createEquipment,
  editEquipment,
  type EquipmentFormState,
} from "./actions";
import { EquipmentForm } from "./EquipmentForm";

// The add and edit form, in a simulated browser. The server actions are
// replaced by mocks, so the tests can see whether the form sent anything,
// and decide what the server answers.
jest.mock("./actions", () => ({
  createEquipment: jest.fn(),
  editEquipment: jest.fn(),
}));

const create = jest.mocked(createEquipment);
const edit = jest.mocked(editEquipment);

beforeEach(() => {
  create.mockReset().mockResolvedValue(null);
  edit.mockReset().mockResolvedValue(null);
});

const tent = { id: "item-1", name: "Tent", description: "Sleeps four." };

function renderForm(item?: typeof tent) {
  const user = userEvent.setup();
  render(<EquipmentForm groupId="group-1" item={item} />);
  return {
    user,
    name: screen.getByRole("textbox", { name: "Name" }),
    description: screen.getByRole("textbox", {
      name: "Description (optional)",
    }),
    button: screen.getByRole<HTMLButtonElement>("button"),
  };
}

// The error message linked to a field by aria-describedby, if there is one.
function errorOf(field: HTMLElement): string | null {
  const id = field.getAttribute("aria-describedby");
  return id ? (document.getElementById(id)?.textContent ?? null) : null;
}

async function expectError(field: HTMLElement, message: string) {
  await waitFor(() => expect(errorOf(field)).toBe(message));
  expect(field.getAttribute("aria-invalid")).toBe("true");
}

// What the form sent: the fields of the FormData passed to the action.
function sentFields(action: typeof create | typeof edit) {
  expect(action).toHaveBeenCalledTimes(1);
  const [previous, formData] = action.mock.calls[0];
  expect(previous).toBeNull();
  return Object.fromEntries(formData);
}

// The server's answer when it refuses the name. Like the real action, it
// sends back the text the form sent.
function nameTooLong(formData: FormData): EquipmentFormState {
  return {
    ok: false,
    code: "INVALID_INPUT",
    message: "Check the highlighted fields.",
    fieldErrors: { name: ["Name can be at most 80 characters."] },
    values: {
      name: String(formData.get("name")),
      description: String(formData.get("description")),
    },
  };
}

describe("EquipmentForm: adding an item", () => {
  it("shows that the name is required when the user leaves it empty", async () => {
    const { user, name } = renderForm();

    await user.click(name);
    await user.tab();

    await expectError(name, "Name is required.");
    expect(create).not.toHaveBeenCalled();
  });

  it("waits until the user leaves the field before showing its error", async () => {
    const { user, name } = renderForm();

    await user.click(name);
    await user.paste("x".repeat(81));
    expect(errorOf(name)).toBeNull();

    await user.tab();
    await expectError(name, "Name can be at most 80 characters.");
  });

  it("checks the name after trimming it, as the server does", async () => {
    const { user, name } = renderForm();

    await user.type(name, "   ");
    await user.tab();

    await expectError(name, "Name is required.");
  });

  it("shows the description's error when the user leaves it", async () => {
    const { user, description } = renderForm();

    await user.click(description);
    await user.paste("x".repeat(501));
    await user.tab();

    await expectError(
      description,
      "Description can be at most 500 characters.",
    );
  });

  it("shows every field's error when the form is submitted, and sends nothing", async () => {
    const { user, name, description, button } = renderForm();

    await user.click(description);
    await user.paste("x".repeat(501));
    await user.click(button);

    await expectError(name, "Name is required.");
    await expectError(
      description,
      "Description can be at most 500 characters.",
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("removes an error as soon as the field is fixed", async () => {
    const { user, name } = renderForm();

    await user.click(name);
    await user.tab();
    await expectError(name, "Name is required.");

    await user.type(name, "Tent");
    await waitFor(() => expect(errorOf(name)).toBeNull());
    expect(name.getAttribute("aria-invalid")).toBeNull();
  });

  it("sends the form to createEquipment when every field passes", async () => {
    const { user, name, description, button } = renderForm();

    await user.type(name, "Tent");
    await user.type(description, "Sleeps four.");
    await user.click(button);

    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(sentFields(create)).toEqual({
      groupId: "group-1",
      name: "Tent",
      description: "Sleeps four.",
    });
    expect(edit).not.toHaveBeenCalled();
  });

  it("shows an error from the server against its field", async () => {
    create.mockImplementation(async (_previous, formData) =>
      nameTooLong(formData),
    );
    const { user, name, button } = renderForm();

    await user.type(name, "Tent");
    await user.click(button);

    await expectError(name, "Name can be at most 80 characters.");
    // The message is shown against the field, not again above the button.
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps what was typed when the server says no", async () => {
    create.mockImplementation(async (_previous, formData) =>
      nameTooLong(formData),
    );
    const { user, name, description, button } = renderForm();

    await user.type(name, "Tent");
    await user.type(description, "Sleeps four.");
    await user.click(button);
    await expectError(name, "Name can be at most 80 characters.");

    expect(name).toHaveProperty("value", "Tent");
    expect(description).toHaveProperty("value", "Sleeps four.");
  });

  it("removes the server's error once the field is changed", async () => {
    create.mockImplementation(async (_previous, formData) =>
      nameTooLong(formData),
    );
    const { user, name, button } = renderForm();

    await user.type(name, "Tent");
    await user.click(button);
    await expectError(name, "Name can be at most 80 characters.");

    await user.type(name, "s");
    await waitFor(() => expect(errorOf(name)).toBeNull());
  });

  it("shows any other error from the server above the button", async () => {
    create.mockResolvedValue({
      ok: false,
      code: "ROLE_NOT_ALLOWED",
      message: "Your role doesn't allow this.",
      values: {},
    });
    const { user, name, button } = renderForm();

    await user.type(name, "Tent");
    await user.click(button);

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Your role doesn't allow this.",
    );
    expect(errorOf(name)).toBeNull();
  });

  it("disables the button while saving", async () => {
    // The server answers when the test says so.
    let answer = () => {};
    create.mockImplementation(
      (_previous, formData) =>
        new Promise((resolve) => {
          answer = () => resolve(nameTooLong(formData));
        }),
    );
    const { user, name, button } = renderForm();

    await user.type(name, "Tent");
    await user.click(button);

    await waitFor(() => expect(button.disabled).toBe(true));
    expect(button.textContent).toBe("Saving…");

    answer();
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(button.textContent).toBe("Add item");
  });
});

describe("EquipmentForm: editing an item", () => {
  it("starts with what the item says now", () => {
    const { name, description, button } = renderForm(tent);

    expect(name).toHaveProperty("value", "Tent");
    expect(description).toHaveProperty("value", "Sleeps four.");
    expect(button.textContent).toBe("Save changes");
  });

  it("sends the changes and the item's id to editEquipment", async () => {
    const { user, name, button } = renderForm(tent);

    await user.clear(name);
    await user.type(name, "Big tent");
    await user.click(button);

    await waitFor(() => expect(edit).toHaveBeenCalled());
    expect(sentFields(edit)).toEqual({
      groupId: "group-1",
      itemId: "item-1",
      name: "Big tent",
      description: "Sleeps four.",
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("checks the fields before sending", async () => {
    const { user, name, button } = renderForm(tent);

    await user.clear(name);
    await user.click(button);

    await expectError(name, "Name is required.");
    expect(edit).not.toHaveBeenCalled();
  });
});
