import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { makePublicRoomState } from "../test/roomState";
import { getStoredDisplayName, setStoredDisplayName } from "../lib/storage";
import { RoomChanges } from "./RoomChanges";

function options() {
  return {
    state: makePublicRoomState(),
    disabled: false,
    changeName: vi.fn(),
    changeRole: vi.fn(),
    changeDeck: vi.fn(),
  };
}

describe("RoomChanges", () => {
  it("hides unavailable actions but lets an existing spectator return to voting", async () => {
    const props = options();
    const self = props.state.participants[0];
    self.isModerator = false;
    Object.assign(props.state.settings, { allowSpectators: false, allowNameChange: false });
    const { rerender } = render(<RoomChanges {...props} />);
    expect(screen.queryByText("Your room options")).toBeNull();
    self.role = "spectator";
    rerender(<RoomChanges {...props} />);
    const user = userEvent.setup();
    await user.click(screen.getByText("Your room options"));
    expect(screen.getByLabelText("Role")).toHaveValue("spectator");
    expect(screen.queryByLabelText("Deck")).toBeNull();
    expect(screen.queryByLabelText("Display name")).toBeNull();
  });

  it("keeps the saved name on rejection and shows a localized denial in the menu", async () => {
    setStoredDisplayName("Alice");
    const props = options();
    props.changeName.mockResolvedValue({
      ok: false,
      error: { code: "NAME_CHANGE_DISABLED", message: "raw error" },
    });
    render(<RoomChanges {...props} />);
    const user = userEvent.setup();
    await user.click(screen.getByText("Your room options"));
    await user.type(screen.getByLabelText("Display name"), " B");
    await user.click(screen.getByRole("button", { name: "Save name" }));
    expect(props.changeName).toHaveBeenCalledWith("ROOM01", "Alice B");
    expect(screen.getByRole("status")).toHaveTextContent("Name changes are disabled in this room.");
    expect(getStoredDisplayName()).toBe("Alice");
  });

  it("lets moderators switch from a custom deck and invalidates pending changes when rounds advance", async () => {
    const props = options();
    props.state.deck = { type: "custom", label: "Our deck", cards: ["1", "2"] };
    const { rerender } = render(<RoomChanges {...props} />);
    const user = userEvent.setup();
    await user.click(screen.getByText("Your room options"));
    const deck = screen.getByLabelText("Deck");
    expect(deck).toHaveDisplayValue("Our deck");
    await user.selectOptions(deck, "tshirt");
    const save = screen.getByRole("button", { name: "Change deck" });
    expect(save).toBeEnabled();
    rerender(<RoomChanges {...props} disabled />);
    expect(save).toBeDisabled();
    rerender(<RoomChanges {...props} state={{ ...props.state, roundRevision: 2 }} />);
    expect(deck).toHaveValue("custom");
    expect(save).toBeDisabled();
    expect(props.changeDeck).not.toHaveBeenCalled();
  });
});
