import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(cleanup);

// Aucun test UI ne joint un vrai serveur : sans ce garde-fou, un match joué
// en test réclamait ses gains au serveur de production (cf. wallet.ts).
vi.stubGlobal("WebSocket", class {
  constructor(url: string) {
    throw new Error(`WebSocket réel interdit en test : ${url}`);
  }
});
