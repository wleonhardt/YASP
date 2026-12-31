import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

function formatViolations(violations: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"]) {
  return violations
    .map((violation) => {
      const targets = violation.nodes.flatMap((node) => node.target).join(", ");
      return `${violation.id}: ${violation.help} [${targets}]`;
    })
    .join("\n");
}

async function expectNoAccessibilityViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, formatViolations(results.violations)).toEqual([]);
}

async function prepareLanding(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByLabel("Display name").fill("A11y Tester");
  await expect(page.getByRole("button", { name: "Create room" })).toBeEnabled();
}

async function openDeckCustomizationModal(page: Page) {
  await prepareLanding(page);
  await page.getByRole("button", { name: "Customize" }).click();
  const dialog = page.getByRole("dialog", { name: "Customize deck" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function createRoom(page: Page) {
  await prepareLanding(page);
  await page.getByRole("button", { name: "Create room" }).click();
  await expect(page).toHaveURL(/\/r\/[A-Z0-9]+$/);
  const roomId = page.url().split("/r/")[1];
  expect(roomId).toMatch(/^[A-Z0-9]+$/);
  return roomId;
}

async function joinRoomAsParticipant(context: BrowserContext, roomId: string, displayName: string) {
  const page = await context.newPage();
  await page.goto(`/r/${roomId}`);
  await expect(page.getByRole("heading", { name: `Join room ${roomId}` })).toBeVisible();
  await page.getByLabel("Display name").fill(displayName);
  await page.getByRole("button", { name: "Join room" }).click();
  await expect(page.getByRole("main")).toBeVisible();
  return page;
}

test("landing page is free of detectable accessibility violations", async ({ page }) => {
  await prepareLanding(page);
  // Check the first enabled frame, before Axe can outlast a fading button.
  const create = page.getByRole("button", { name: "Create room" });
  expect(await create.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await expectNoAccessibilityViolations(page);
});

test("deck customization modal is free of detectable accessibility violations", async ({ page }) => {
  await openDeckCustomizationModal(page);
  await expectNoAccessibilityViolations(page);
});

test("room page basic state is free of detectable accessibility violations", async ({ page }) => {
  await createRoom(page);
  await expect(page.getByRole("main")).toBeVisible();
  await expectNoAccessibilityViolations(page);
});

test("cards and the confirmed vote use legible symbols and labels across themes", async ({ page }) => {
  const dialog = await openDeckCustomizationModal(page);
  await dialog.getByRole("tab", { name: "Custom" }).click();
  await dialog.getByLabel("Cards").fill("2, 5, S, XXL, Unsure");
  await dialog.getByRole("button", { name: "Use deck" }).click();
  await page.getByRole("button", { name: "Create room" }).click();

  const deck = page.locator(".vote-deck");
  const isArcade = await page.evaluate(() => document.documentElement.hasAttribute("data-arcade"));
  const bodyFont = await page.locator("body").evaluate((body) => getComputedStyle(body).fontFamily);
  for (const value of ["2", "5", "S", "XXL", "Unsure"]) {
    const font = isArcade && value !== "Unsure" ? /^"Press Start 2P"/ : bodyFont;
    const card = deck.getByRole("button", { name: value, exact: true });
    await expect(card.getByText(value, { exact: true })).toHaveCSS("font-family", font);
    await card.click();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    const selected = deck.getByRole("heading").getByText(value, { exact: true });
    await expect(selected).toHaveCSS("font-family", font);
    await expect(selected).toHaveCSS("font-size-adjust", "none");
  }
});

test("transfer-host disclosure open state is free of detectable accessibility violations", async ({
  page,
  browser,
}) => {
  const transferGroupLabel = /^Transfer (host|moderation)$/;
  const roomId = await createRoom(page);
  const participantContext = await browser.newContext();

  try {
    await joinRoomAsParticipant(participantContext, roomId, "Second voter");
    await expect(page.getByText("Second voter")).toBeVisible();
    await page.getByRole("button", { name: /Open session preferences/ }).click();
    const preferencesDialog = page.getByRole("dialog", { name: "Session preferences" });
    await preferencesDialog.getByRole("button", { name: "Moderator controls" }).click();
    const moderatorDialog = page.getByRole("dialog", { name: "Moderator controls" });
    await expect(moderatorDialog).toBeVisible();
    await moderatorDialog.getByRole("button", { name: /^Transfer$/ }).click();
    const transferGroup = moderatorDialog.getByRole("group", { name: transferGroupLabel });
    await expect(transferGroup).toBeVisible();
    await expect(transferGroup.getByLabel("New moderator")).toHaveValue(/.+/);
    await expectNoAccessibilityViolations(page);
  } finally {
    await participantContext.close().catch(() => {});
  }
});

test("session-replaced state is free of detectable accessibility violations", async ({ page }) => {
  await createRoom(page);
  const replacementPage = await page.context().newPage();

  try {
    await replacementPage.goto(page.url());
    await expect(replacementPage.getByRole("main")).toBeVisible();
    await expect(page.getByRole("heading", { name: "This tab is now read-only" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Take control in this tab" })).toBeVisible();
    await expectNoAccessibilityViolations(page);
  } finally {
    await replacementPage.close();
  }
});

test("custom deck modal validation state is free of detectable accessibility violations", async ({
  page,
}) => {
  const dialog = await openDeckCustomizationModal(page);
  await dialog.getByRole("tab", { name: "Custom" }).click();
  await expect(dialog.getByText("Add at least one card.")).toBeVisible();
  await expect(dialog.getByLabel("Cards")).toBeVisible();
  await expectNoAccessibilityViolations(page);
});

test("Press Start screen is free of detectable accessibility violations", async ({ page }) => {
  await page.goto("/");
  const isCalm = await page.evaluate(() => !document.documentElement.hasAttribute("data-arcade"));
  test.skip(isCalm, "Calm themes have no Press Start screen");

  await page.evaluate(() => localStorage.removeItem("yasp-arcade-sound"));
  await page.reload();
  const dialog = page.getByRole("dialog", { name: "Press Start" });
  await expect(dialog).toBeVisible();
  await expectNoAccessibilityViolations(page);

  await dialog.getByRole("button", { name: "Start quiet" }).click();
  await expect(dialog).toBeHidden();
});

test("mini-game is free of detectable accessibility violations, waiting and in play", async ({ page }) => {
  await createRoom(page);
  const isCalm = await page.evaluate(() => !document.documentElement.hasAttribute("data-arcade"));
  test.skip(isCalm, "Calm themes have no mini-game");

  await page.getByRole("button", { name: "5", exact: true }).click();
  const play = page.getByRole("button", { name: "Play", exact: true });
  await expect(play).toBeVisible();
  await expectNoAccessibilityViolations(page);

  await play.click();
  const game = page.getByRole("application");
  await expect(game).toBeFocused();
  await expectNoAccessibilityViolations(page);

  await page.keyboard.press("Escape");
  const replay = page.getByRole("button", { name: "Play again" });
  await expect(replay).toBeFocused();
  // The game may end by itself during Axe. Escape must also be safe on the replay button.
  await replay.press("Escape");
  await replay.press("2");
  await expect(replay).toBeFocused();
  await expect(page.getByRole("button", { name: "5", exact: true })).toHaveAttribute("aria-pressed", "true");
});
