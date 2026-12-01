import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tFor } from "../../../i18n/core";
import { SandboxView } from "./SandboxView";

const en = (key: string) => tFor("en", key);

function renderSandbox() {
  const onStart = vi.fn();
  render(<SandboxView onStart={onStart} onGoConstellation={vi.fn()} onGoRanked={vi.fn()} onBack={vi.fn()} />);
  return onStart;
}
const play = () => fireEvent.click(screen.getByRole("button", { name: en("lobby.play") }));

describe("Entraînement — enjeu du match classique", () => {
  it("joue sans enjeu par défaut, comme l'annonce la tuile", () => {
    const onStart = renderSandbox();
    expect(screen.getByRole("button", { name: en("lobby.stakes.none") })).toHaveAttribute("aria-pressed", "true");
    play();
    expect(onStart).toHaveBeenCalledWith("training", 3);
  });

  it("« Avec XP » lance un match Détendu", () => {
    const onStart = renderSandbox();
    fireEvent.click(screen.getByRole("button", { name: en("lobby.stakes.xp") }));
    play();
    expect(onStart).toHaveBeenCalledWith("casual", 3);
  });

  it("n'affiche l'enjeu que pour le mode classique", () => {
    renderSandbox();
    fireEvent.click(screen.getByRole("button", { name: en("mode.constellation") }));
    expect(screen.queryByRole("button", { name: en("lobby.stakes.none") })).not.toBeInTheDocument();
  });
});
