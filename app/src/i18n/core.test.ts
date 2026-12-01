import { describe, expect, it } from "vitest";
import { tFor } from "./core";
import en from "./locales/en";
import fr from "./locales/fr";
import ja from "./locales/ja";

describe("tFor", () => {
  it("returns the locale's own string", () => {
    expect(tFor("fr", "mode.constellation")).toBe(fr["mode.constellation"]);
  });

  it("falls back to English for a key the locale lacks", () => {
    const enOnly = Object.keys(en).find((k) => !(k in ja));
    expect(enOnly).toBeDefined();
    expect(tFor("ja", enOnly!)).toBe(en[enOnly!]);
  });

  it("falls back to the key itself when no locale has it", () => {
    expect(tFor("fr", "nope.never")).toBe("nope.never");
  });

  it("interpolates its parameters", () => {
    expect(tFor("en", "a {n} b {n} {m}", { n: 7, m: "x" })).toBe("a 7 b 7 x");
  });

  it("leaves unknown placeholders in place", () => {
    expect(tFor("en", "missing {x} key", { y: 1 })).toBe("missing {x} key");
  });
});
