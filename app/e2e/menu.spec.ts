import { expect, test } from "@playwright/test";
import { enterAsGuest } from "./guest";

test("offers the five accessible modes, Constellation Pro is on standby", async ({ page }) => {
  await enterAsGuest(page);
  for (const mode of ["Training", "Online", "Ranked", "Constellation", "Constellation Ranked"]) {
    await expect(page.getByRole("button", { name: new RegExp(`^${mode}\\b`) }).first()).toBeVisible();
  }
  await expect(page.getByText("Constellation Pro")).toHaveCount(0);
});
