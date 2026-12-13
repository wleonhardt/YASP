import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  createWatchdog,
  detectTier,
  resolveTier,
  setEffectsPreference,
  stepEffectsDown,
  useEffectsPreference,
  useEffectsTier,
} from "./tier";

const STRONG = { cores: 8, memoryGb: 16 };

describe("detectTier", () => {
  it("gives a capable device the full tier", () => {
    expect(detectTier(STRONG)).toBe("full");
  });

  it("gives a device with few cores or little memory the lite tier", () => {
    expect(detectTier({ cores: 4, memoryGb: 16 })).toBe("lite");
    expect(detectTier({ cores: 8, memoryGb: 2 })).toBe("lite");
  });

  it("assumes a capable device when the browser reports nothing", () => {
    expect(detectTier({})).toBe("full");
  });
});

describe("resolveTier", () => {
  it("is off with reduced motion or forced colours, whatever was chosen", () => {
    expect(resolveTier("full", STRONG, "full", true)).toBe("off");
  });

  it("lets a chosen tier beat detection in either direction", () => {
    expect(resolveTier("full", { cores: 2 }, "full", false)).toBe("full");
    expect(resolveTier("off", STRONG, "full", false)).toBe("off");
  });

  it("lets the watchdog's cap lower the tier but never raise it", () => {
    expect(resolveTier("auto", STRONG, "lite", false)).toBe("lite");
    expect(resolveTier("off", STRONG, "lite", false)).toBe("off");
  });
});

describe("createWatchdog", () => {
  it("reports slow once sixty frames average over 24 ms", () => {
    const onSlow = vi.fn();
    const record = createWatchdog(onSlow);

    for (let frame = 0; frame < 59; frame += 1) {
      record(30);
    }
    expect(onSlow).not.toHaveBeenCalled();
    record(30);
    expect(onSlow).toHaveBeenCalledTimes(1);
  });

  it("stays quiet at a normal frame rate, even with a few slow frames", () => {
    const onSlow = vi.fn();
    const record = createWatchdog(onSlow);

    for (let frame = 0; frame < 600; frame += 1) {
      record(frame % 20 === 0 ? 60 : 16.7);
    }
    expect(onSlow).not.toHaveBeenCalled();
  });
});

describe("effects tier setting", () => {
  it("remembers the chosen tier", () => {
    const preference = renderHook(() => useEffectsPreference());
    const tier = renderHook(() => useEffectsTier());

    act(() => setEffectsPreference("lite"));

    expect(preference.result.current).toBe("lite");
    expect(tier.result.current).toBe("lite");
    expect(localStorage.getItem("yasp-arcade-effects")).toBe("lite");
  });

  it("steps down one tier at a time and stops at off", () => {
    const tier = renderHook(() => useEffectsTier());
    act(() => setEffectsPreference("full"));

    act(() => stepEffectsDown());
    expect(tier.result.current).toBe("lite");
    act(() => stepEffectsDown());
    expect(tier.result.current).toBe("off");
    act(() => stepEffectsDown());
    expect(tier.result.current).toBe("off");
  });

  it("forgets a step down when the person chooses a tier again", () => {
    const tier = renderHook(() => useEffectsTier());
    act(() => setEffectsPreference("full"));
    act(() => stepEffectsDown());

    act(() => setEffectsPreference("full"));

    expect(tier.result.current).toBe("full");
  });
});
