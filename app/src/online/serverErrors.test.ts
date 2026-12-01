import { describe, expect, it } from "vitest";
import { tFor } from "../i18n/core";
import { SERVER_ERROR_CODES, serverErrorKey, serverErrorText } from "./serverErrors";

const SERVER_SOURCES = import.meta.glob<string>(
  ["../../../crates/rpsls-server/src/dispatch.rs", "../../../crates/rpsls-server/src/hello.rs", "../../../crates/rpsls-server/src/main.rs"],
  { query: "?raw", import: "default", eager: true },
);

/** Codes des erreurs génériques (`ServerMessage::Error`) émises par le serveur. */
function serverCodes(): Set<string> {
  const codes = new Set<string>();
  for (const src of Object.values(SERVER_SOURCES)) {
    for (const m of src.matchAll(/reply_error\(\s*session,\s*"([a-z_]+)"/g)) codes.add(m[1]);
    for (const m of src.matchAll(/ServerMessage::Error\s*\{[^}]*?code:\s*"([a-z_]+)"/g)) codes.add(m[1]);
  }
  return codes;
}

describe("server error codes", () => {
  it("knows every generic error code the server can send", () => {
    const codes = serverCodes();
    expect(codes.size).toBeGreaterThan(5);
    for (const code of codes) expect(SERVER_ERROR_CODES, code).toContain(code);
  });

  it("translates every known code in English and French", () => {
    for (const code of [...SERVER_ERROR_CODES, "unknown"]) {
      const key = `online.serverErr.${code}`;
      expect(tFor("en", key), key).not.toBe(key);
      expect(tFor("fr", key), key).not.toBe(key);
    }
  });

  it("maps an unknown code to the generic message, which names the code", () => {
    expect(serverErrorKey("weird")).toBe("online.serverErr.unknown");
    expect(serverErrorKey("server_full")).toBe("online.serverErr.server_full");
    expect(serverErrorText(null)).toContain("unknown");
  });
});
