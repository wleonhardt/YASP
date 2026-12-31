import { describe, expect, it } from "vitest";
import i18n, { resources } from "./index";
import { SUPPORTED_LOCALES } from "./config";
import { roomErrorMessage } from "./roomErrors";

describe.each(SUPPORTED_LOCALES)("room failures in %s", (locale) => {
  it("uses translated copy for rejected input, missing rooms, denials and unknown codes", () => {
    const t = i18n.getFixedT(locale);
    const { roomErrors, room } = resources[locale].common;
    expect(roomErrorMessage(t, "ROOM_NOT_FOUND")).toBe(room.roomMissing);
    expect(roomErrorMessage(t, "INVALID_NAME")).toBe(roomErrors.name);
    expect(roomErrorMessage(t, "INVALID_ROOM_ID")).toBe(roomErrors.code);
    expect(roomErrorMessage(t, "NOT_ALLOWED")).toBe(roomErrors.denied);
    expect(roomErrorMessage(t, "NAME_CHANGE_DISABLED")).toBe(roomErrors.rename);
    expect(roomErrorMessage(t, "ROLE_CHANGE_DISABLED")).toBe(roomErrors.switchRole);
    expect(roomErrorMessage(t, "UNKNOWN_CODE")).toBe(roomErrors.fallback);
    expect(roomErrorMessage(t, "constructor")).toBe(roomErrors.fallback);
  });
});
