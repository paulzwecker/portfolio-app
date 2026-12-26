import { expect, test } from "@playwright/test";

test("flow controls retain focus, scroll and the edited transport leg across worker updates", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await page.getByRole("button", { name: "Load example schedule" }).click();
  const freezer = page.getByRole("region", { name: "Freezer reservations" });
  await expect(freezer).toBeVisible();
  await page.getByText("Flow settings", { exact: true }).click();
  const follow = page.getByLabel("Follow machine availability");
  await follow.evaluate((input) => input.scrollIntoView({ block: "center" }));
  const y = () => follow.evaluate((input) => input.getBoundingClientRect().top);
  const before = await y();
  await follow.check();
  await expect(freezer).toBeVisible();
  await expect(follow).toBeFocused();
  await expect(follow).toBeInViewport();
  expect(Math.abs((await y()) - before)).toBeLessThan(80);

  const leg = page.getByLabel("Transport leg");
  const key = JSON.stringify(["TK", "RT"]);
  await leg.selectOption(key);
  const time = page.getByLabel("Travel time", { exact: true });
  await time.fill("30");
  await time.press("Enter");
  await expect(freezer).toBeVisible();
  await expect(leg).toHaveValue(key);
  await expect(time).toHaveValue("30");
  await expect(time).toBeInViewport();

  // The expanded editor must not push the next view's results below the fold.
  await page.getByRole("button", { name: "Results", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Campaign results" }),
  ).toBeInViewport();
  await expect(time).toBeHidden();
  await page.getByRole("button", { name: "Freezer", exact: true }).click();
  await expect(time).toBeVisible();
  await expect(time).toHaveValue("30");
});
