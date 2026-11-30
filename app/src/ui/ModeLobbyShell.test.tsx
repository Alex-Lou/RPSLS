import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useTopBarSpec } from "../nav/topBarStore";
import { LobbyPrimaryButton, LobbySection, ModeLobbyShell } from "./ModeLobbyShell";

describe("ModeLobbyShell", () => {
  it("renders the hero, the settings and the actions", () => {
    render(
      <ModeLobbyShell title="Constellation" tagline="Three lanes" icon="🌌" cta={<button>Play</button>} secondary={<span>Rules</span>}>
        <p>settings</p>
      </ModeLobbyShell>,
    );
    for (const text of ["Three lanes", "settings", "Play", "Rules"]) expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("publishes its title and back action to the top bar, then releases it", () => {
    const onBack = vi.fn();
    const spec = renderHook(() => useTopBarSpec());
    const { unmount } = render(<ModeLobbyShell title="Classé" icon="🏆" onBack={onBack}><p /></ModeLobbyShell>);
    spec.rerender();
    expect(spec.result.current).toMatchObject({ title: "Classé", onBack });
    unmount();
    spec.rerender();
    expect(spec.result.current?.title).not.toBe("Classé");
  });
});

describe("lobby building blocks", () => {
  it("labels a section and shows its hint", () => {
    render(<LobbySection label="Length" hint="First to 2"><p>picker</p></LobbySection>);
    for (const text of ["Length", "First to 2", "picker"]) expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("fires the primary action", () => {
    const onClick = vi.fn();
    render(<LobbyPrimaryButton onClick={onClick}>Play</LobbyPrimaryButton>);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
