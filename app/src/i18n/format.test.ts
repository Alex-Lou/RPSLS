// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "../store/store";
import { formatCompact, formatNumber } from "./format";

beforeEach(() => useStore.setState({ locale: "en" }));

describe("formatNumber", () => {
  it("groups thousands the way the active locale does", () => {
    expect(formatNumber(1234)).toBe("1,234");
    useStore.setState({ locale: "fr" });
    expect(formatNumber(1234)).toBe((1234).toLocaleString("fr"));
  });
});

describe("formatCompact", () => {
  it("shows the full amount below 100 000", () => {
    expect(formatCompact(99_999)).toBe("99,999");
  });

  it("switches to thousands, then millions", () => {
    expect(formatCompact(100_000)).toBe("100k");
    expect(formatCompact(1_000_000)).toBe("1M");
    expect(formatCompact(1_250_000)).toBe("1.3M");
  });
});
