import { describe, expect, it } from "vitest";
import { consumeOnlineIntent, setOnlineIntent } from "./onlineIntent";

describe("online intent", () => {
  it("is consumed exactly once", () => {
    setOnlineIntent({ mode: "classic", bestOf: 5, autoQueue: true, ladder: "classe" });
    expect(consumeOnlineIntent()).toEqual({ mode: "classic", bestOf: 5, autoQueue: true, ladder: "classe" });
    expect(consumeOnlineIntent()).toBeNull();
  });

  it("keeps only the latest intent", () => {
    setOnlineIntent({ mode: "classic" });
    setOnlineIntent({ mode: "lanes", winTo: 2 });
    expect(consumeOnlineIntent()).toEqual({ mode: "lanes", winTo: 2 });
  });
});
