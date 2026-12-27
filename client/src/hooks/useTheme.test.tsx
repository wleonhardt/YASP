import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { pickTheme } from "../arcade/themes/pick";
import { ARCADE_THEME_IDS } from "../arcade/themes/registry";
import { ThemePicker } from "../components/ThemePicker";
import { ThemeToggle } from "../components/ThemeToggle";
import { useRoomTheme, useTheme } from "./useTheme";

const root = document.documentElement;

describe("useTheme", () => {
  it("starts in an arcade theme when nothing is stored", () => {
    const { result } = renderHook(() => useTheme());

    expect(result.current.preference).toBe("arcade");
    expect(ARCADE_THEME_IDS).toContain(result.current.theme);
    expect(result.current.isCalm).toBe(false);
  });

  it("keeps a Calm choice stored by an earlier version", () => {
    localStorage.setItem("yasp-theme", "light");

    const { result } = renderHook(() => useTheme());

    expect(result.current.theme).toBe("light");
    expect(result.current.isCalm).toBe(true);
  });

  it("locks one arcade theme and remembers it", () => {
    const { result } = renderHook(() => useTheme());

    act(() => result.current.setPreference("phosphor"));

    expect(result.current.theme).toBe("phosphor");
    expect(root.getAttribute("data-arcade")).toBe("phosphor");
    expect(localStorage.getItem("yasp-theme")).toBe("phosphor");
  });

  it("removes the arcade layer entirely in Calm", () => {
    const { result } = renderHook(() => useTheme());

    act(() => result.current.setPreference("light"));

    expect(root.getAttribute("data-theme")).toBe("light");
    expect(root.hasAttribute("data-arcade")).toBe(false);
  });
});

describe("useRoomTheme", () => {
  it("shows the room's theme for the round and follows round changes", () => {
    const { rerender } = renderHook(({ round }) => useRoomTheme("ABC123", round), {
      initialProps: { round: 1 },
    });
    expect(root.getAttribute("data-arcade")).toBe(pickTheme("ABC123", 1));

    rerender({ round: 2 });
    expect(root.getAttribute("data-arcade")).toBe(pickTheme("ABC123", 2));
  });

  it("does not override a locked theme or Calm", () => {
    const theme = renderHook(() => useTheme());
    act(() => theme.result.current.setPreference("pocket-lcd"));

    renderHook(() => useRoomTheme("ABC123", 1));
    expect(root.getAttribute("data-arcade")).toBe("pocket-lcd");

    act(() => theme.result.current.setPreference("dark"));
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(root.hasAttribute("data-arcade")).toBe(false);
  });
});

describe("ThemeToggle", () => {
  it("switches to Calm in one click and back to arcade in one more", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    await user.click(screen.getByRole("button", { name: "Switch to calm mode" }));
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(root.hasAttribute("data-arcade")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Switch to arcade mode" }));
    expect(root.getAttribute("data-theme")).toBe("arcade");
    expect(root.hasAttribute("data-arcade")).toBe(true);
  });
});

describe("ThemePicker", () => {
  it("offers the round-by-round option, every arcade theme, and both Calm themes", () => {
    render(<ThemePicker />);

    expect(screen.getAllByRole("option")).toHaveLength(1 + ARCADE_THEME_IDS.length + 2);
    expect(screen.getByRole("combobox", { name: "Theme" })).toHaveValue("arcade");
  });

  it("applies the chosen theme", async () => {
    const user = userEvent.setup();
    render(<ThemePicker />);

    await user.selectOptions(screen.getByRole("combobox", { name: "Theme" }), "VHS Glitch");
    expect(root.getAttribute("data-arcade")).toBe("vhs-glitch");

    await user.selectOptions(screen.getByRole("combobox", { name: "Theme" }), "Calm light");
    expect(root.getAttribute("data-theme")).toBe("light");
  });
});
