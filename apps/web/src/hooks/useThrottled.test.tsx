import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useThrottled } from "./useThrottled";

// performance.now() doit avancer avec les faux minuteurs (non simulé par défaut).
beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }));
afterEach(() => vi.useRealTimers());

describe("useThrottled", () => {
  it("limite les mises à jour et livre toujours la dernière valeur", () => {
    const { result, rerender } = renderHook(({ v }) => useThrottled(v, 250), {
      initialProps: { v: 0 },
    });
    // Première livraison à t = 250 ms ; les 10 changements suivants tombent tous
    // dans la fenêtre [250, 500[ : un seul envoi, à la fin de la fenêtre.
    act(() => vi.advanceTimersByTime(260));
    expect(result.current).toBe(0);
    for (let i = 1; i <= 10; i++) {
      rerender({ v: i });
      act(() => vi.advanceTimersByTime(20)); // 10 changements en 200 ms
    }
    expect(result.current).toBe(0); // t = 460 ms : fenêtre encore ouverte
    act(() => vi.advanceTimersByTime(300));
    expect(result.current).toBe(10);
  });
});
