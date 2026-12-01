import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REVEAL_SUSPENSE_MS } from "../../../match/revealTiming";
import { Countdown } from "./Countdown";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const elapse = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("Countdown du Classique local", () => {
  it("dure le même suspense qu'en ligne", () => {
    const onDone = vi.fn();
    render(<Countdown labelA="A" labelB="B" onDone={onDone} />);
    for (let t = 0; t < REVEAL_SUSPENSE_MS - 1; t += 1) elapse(1);
    expect(onDone).not.toHaveBeenCalled();
    elapse(1);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("un nouveau rendu du parent ne relance pas le décompte", () => {
    const first = vi.fn();
    const { rerender } = render(<Countdown labelA="A" labelB="B" onDone={first} />);
    const second = vi.fn();
    for (let t = 10; t <= REVEAL_SUSPENSE_MS + 50; t += 10) {
      elapse(10);
      if (t % 100 === 0) rerender(<Countdown labelA="A" labelB="B" onDone={second} />);
    }
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });
});
