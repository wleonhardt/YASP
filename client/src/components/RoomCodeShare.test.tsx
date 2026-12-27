import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RoomCodeShare } from "./RoomCodeShare";

describe("RoomCodeShare", () => {
  it("names the copy button from its visible room code and action label", () => {
    render(<RoomCodeShare roomId="ROOM01" onCopyError={vi.fn()} />);

    const button = screen.getByRole("button", { name: /copy link/i });

    // WCAG 2.5.3 Label in Name: the accessible name must contain the visible text.
    expect(button).toHaveAccessibleName(expect.stringContaining("ROOM01"));
    expect(button).not.toHaveAttribute("aria-label");
  });
});
