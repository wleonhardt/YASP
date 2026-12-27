import { describe, expect, it } from "vitest";
import { pickTheme } from "./pick";
import { ARCADE_THEME_IDS } from "./registry";

const ROOM_IDS = ["ABC123", "ZZZ999", "Q7W8E9", "A", "ROOM42", "X1Y2Z3"];

describe("pickTheme", () => {
  it("gives every client the same theme for the same room and round", () => {
    expect(pickTheme("ABC123", 3)).toBe(pickTheme("ABC123", 3));
  });

  it("shows every theme once before repeating", () => {
    for (const roomId of ROOM_IDS) {
      const firstCycle = ARCADE_THEME_IDS.map((_, index) => pickTheme(roomId, index + 1));
      expect(new Set(firstCycle).size).toBe(ARCADE_THEME_IDS.length);
    }
  });

  it("never shows the same theme in two consecutive rounds", () => {
    for (const roomId of ROOM_IDS) {
      for (let round = 1; round < ARCADE_THEME_IDS.length * 3; round += 1) {
        expect(pickTheme(roomId, round + 1)).not.toBe(pickTheme(roomId, round));
      }
    }
  });

  it("orders themes differently in different rooms", () => {
    const orders = ROOM_IDS.map((roomId) =>
      ARCADE_THEME_IDS.map((_, index) => pickTheme(roomId, index + 1)).join(",")
    );
    expect(new Set(orders).size).toBeGreaterThan(1);
  });
});
