import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { SUPPORTED_LOCALES } from "../../client/src/i18n/config";
import type messages from "../../client/src/i18n/locales/en/common.json";

test.use({ reducedMotion: "reduce" });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const preferences = (page: Page) => page.getByRole("button", { name: /Open session preferences/ });

async function create(page: Page) {
  await page.goto("/");
  await page.getByLabel("Display name").fill("Ada");
  await page.getByLabel("Deck", { exact: true }).selectOption("modified_fibonacci");
  await button(page, "Create room").click();
  await expect(button(page, "100")).toBeEnabled();
}

async function join(page: Page, url: string, card = "100") {
  await page.goto(url);
  await expect(page.getByText("Enter your name and choose a role to join.")).toBeVisible();
  await page.getByLabel("Display name").fill("Casey");
  await button(page, "Join room").click();
  await expect(button(page, card)).toBeEnabled();
}

async function hitTest(target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await expect(target).toBeInViewport({ ratio: 0.99 });
  expect(
    await target.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    })
  ).toBe(true);
}

async function checkRoomCodeFits(page: Page) {
  const code = page.locator(".room-code-share__code");
  await expect(code).toBeVisible();
  const codeRight = await code.evaluate((el) => el.getBoundingClientRect().right);
  const actionsLeft = await page
    .locator(".topbar__actions")
    .evaluate((el) => el.getBoundingClientRect().left);
  expect(codeRight).toBeLessThan(actionsLeft);
  const action = page.locator(".room-code-share__action");
  if (await action.count()) {
    expect(await action.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
}

async function checkPreferences(page: Page, phone: boolean) {
  const trigger = preferences(page);
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Session preferences" });
  await expect(panel).toBeInViewport({ ratio: 0.99 });
  await expect(panel).toBeFocused();
  const language = panel.getByRole("combobox", { name: "Language" });
  await language.focus();
  await hitTest(language);
  const close = panel.getByRole("button", { name: "Close", exact: true });
  if (phone) {
    await expect(close).toBeInViewport({ ratio: 0.99 });
    await close.click();
  } else {
    await page.keyboard.press("Escape");
  }
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
}

test("long decks leave actions reachable and preferences fit the viewport", async ({ page, browser }) => {
  const guest = await browser.newContext({
    storageState: await page.context().storageState(),
    reducedMotion: "reduce",
  });
  try {
    await create(page);
    const voter = await guest.newPage();
    await join(voter, page.url());
    for (const [width, height] of [
      [320, 568],
      [375, 667],
      [390, 844],
    ]) {
      for (const user of [page, voter]) {
        await user.setViewportSize({ width, height });
        await checkRoomCodeFits(user);
        await checkPreferences(user, true);
        const bar = user.locator(user === page ? ".round-action-bar" : ".round-action-bar__hint");
        const deck = user.locator(".vote-deck");
        await expect(bar).toBeVisible();
        expect(await deck.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(
          await bar.evaluate((el) => el.getBoundingClientRect().bottom)
        );
        if (user === page) {
          await hitTest(button(user, "Reveal votes"));
          await hitTest(button(user, "Start"));
        } else {
          await expect(button(user, "Reveal votes")).toHaveCount(0);
        }
        await hitTest(button(user, "100"));
      }
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await checkPreferences(page, false);
  } finally {
    await guest.close();
  }
});

test("closing preferences and going offline preserve votes, leaving preserves the reveal", async ({
  page,
  browser,
}) => {
  const guest = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: { width: 375, height: 667 },
    reducedMotion: "reduce",
  });
  try {
    await create(page);
    const voter = await guest.newPage();
    await join(voter, page.url());
    await button(page, "3").click();
    await expect(button(page, "3")).toHaveAttribute("aria-pressed", "true");
    await button(voter, "8").click();
    await expect(button(voter, "8")).toHaveAttribute("aria-pressed", "true");
    await preferences(page).click();
    await page.keyboard.press("2");
    await page.keyboard.press("Escape");
    await expect(preferences(page)).toBeFocused();
    await guest.setOffline(true);
    await expect(button(voter, "3")).toBeDisabled();
    await button(voter, "3").evaluate((el) => (el as HTMLButtonElement).click());
    await expect(button(voter, "8")).toHaveAttribute("aria-pressed", "true");
    await guest.setOffline(false);
    await expect(button(voter, "8")).toBeEnabled();
    await expect(button(voter, "8")).toHaveAttribute("aria-pressed", "true");
    await button(page, "Reveal votes").click();
    const results = page.locator(".results-panel");
    await expect(results).toContainText("No consensus");
    await expect(
      results
        .locator(".results-panel__stat")
        .filter({ hasText: "Average" })
        .locator(".results-panel__stat-value")
    ).toHaveText("5.5");
    await expect(results).toContainText("Nearest card · 5");
    await expect(voter.locator(".results-panel")).toContainText("No consensus");
    await voter.locator(".topbar__leave-button").click();
    await expect(voter).toHaveURL(/\/$/);
    await expect(page.getByText("Casey", { exact: true })).toHaveCount(0);
    await expect(results).toContainText("No consensus");
    await button(page, "View round report").click();
    await expect(page.getByRole("row").filter({ hasText: "Casey" })).toContainText("8");
    await expect(page.getByRole("row").filter({ hasText: "Ada" })).toContainText("3");
  } finally {
    await guest.close();
  }
});

test("only explicit takeover lets a replaced tab rejoin", async ({ page }) => {
  await create(page);
  const next = await page.context().newPage();
  await next.goto(page.url());
  const takeover = button(page, "Take control in this tab");
  await expect(takeover).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(takeover).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(takeover).toBeEnabled();
  await expect(button(page, "3")).toBeDisabled();
  await button(next, "8").click();
  await expect(button(next, "8")).toHaveAttribute("aria-pressed", "true");
  await takeover.click();
  await expect(button(next, "Take control in this tab")).toBeVisible();
  await expect(button(page, "8")).toBeEnabled();
  await expect(button(page, "8")).toHaveAttribute("aria-pressed", "true");
});

for (const locale of SUPPORTED_LOCALES) {
  test(`storage and expiry notices in ${locale} match a room session on mobile`, async ({ page }) => {
    const { landing, room } = JSON.parse(
      readFileSync(`client/src/i18n/locales/${locale}/common.json`, "utf8")
    ) as typeof messages;
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/");
    await page.getByRole("combobox", { name: "Language" }).selectOption(locale);
    const note = page.getByText(landing.roomNote, { exact: true });
    await expect(note).toBeVisible();
    await note.scrollIntoViewIfNeeded();
    await expect(note).toBeInViewport({ ratio: 0.99 });
    await page.getByLabel(landing.displayNameLabel).fill("Ada");
    await button(page, landing.createRoom).click();
    await expect(button(page, "5")).toBeEnabled();

    const storage = () =>
      page.evaluate(() => ({
        local: { ...localStorage },
        tab: { ...sessionStorage },
      }));
    const saved = await storage();
    expect(saved.local).toMatchObject({
      "yasp.sessionId": expect.any(String),
      "yasp.displayName": "Ada",
      "yasp.role": "voter",
      "yasp.locale": locale,
    });

    await button(page, "5").click();
    await expect(button(page, "5")).toHaveAttribute("aria-pressed", "true");
    await button(page, room.revealVotes).click();
    await button(page, room.sessionReport.openButton).click();
    const report = page.getByRole("dialog");
    const footer = report.getByText(room.sessionReport.ephemeralNote, { exact: true });
    await footer.scrollIntoViewIfNeeded();
    await expect(footer).toBeInViewport({ ratio: 0.99 });
    await expect(report.getByRole("button", { name: room.roundReport.exportCsv })).toBeEnabled();
    expect(await storage()).toEqual(saved);
    await page.goto("/");
    await expect(page.getByLabel(landing.displayNameLabel)).toHaveValue("Ada");
    await expect(note).toBeVisible();
  });
}

test("storage write failures allow quiet entry and preserve moderator identity", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem("yasp-arcade-sound");
    Object.defineProperty(Storage.prototype, "setItem", {
      value: () => {
        throw new DOMException("Denied", "SecurityError");
      },
    });
  });
  await page.goto("/");
  await button(page, "Start quiet").click();
  await page.getByLabel("Display name").fill("Ada");
  await button(page, "Create room").click();
  await expect(button(page, "3")).toBeEnabled();
  await expect(button(page, "Start")).toBeEnabled();
  await expect(page.getByRole("dialog", { name: "Press Start" })).toHaveCount(0);
});

// Socket.IO supplies a variable query string. Match the test server and path exactly.
function roomSocketMatcher() {
  const endpoint = new URL("/socket.io/", test.info().project.use.baseURL);
  endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
  return (url: URL) => url.origin === endpoint.origin && url.pathname === endpoint.pathname;
}

// Alter just the first Socket.IO command. The handshake, later commands,
// disconnect and broadcasts still exercise the real local server.
async function interceptFirst(page: Page, command: "create_room" | "join_room", failure: "full" | "drop") {
  let count = 0;
  await page.routeWebSocket(roomSocketMatcher(), (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      const packet = typeof message === "string" ? /^42(\d+)\["(\w+)",/.exec(message) : null;
      if (packet && packet[2] === command && ++count === 1) {
        if (failure === "full") {
          ws.send(
            `43${packet[1]}[${JSON.stringify({ ok: false, error: { code: "ROOM_FULL", message: "At capacity" } })}]`
          );
        }
        return;
      }
      server.send(message);
    });
  });
  return () => count;
}

for (const remembered of [true, false]) {
  test(`full-room invitation with ${remembered ? "remembered" : "manually entered"} name`, async ({
    page,
    browser,
  }) => {
    const guest = await browser.newContext({ storageState: await page.context().storageState() });
    try {
      await create(page);
      const voter = await guest.newPage();
      const joins = await interceptFirst(voter, "join_room", "full");
      if (remembered) await voter.addInitScript(() => localStorage.setItem("yasp.displayName", "Casey"));
      await voter.goto(page.url());
      if (!remembered) {
        await voter.getByLabel("Display name").fill("Casey");
        await button(voter, "Join room").click();
      }
      await expect(voter.getByRole("heading", { name: "This room is full" })).toBeVisible();
      await expect(button(voter, "Back")).toBeEnabled();
      await expect(button(voter, "Retry")).toBeEnabled();
      if (remembered) {
        await button(voter, "Retry").click();
        await expect(button(voter, "3")).toBeEnabled();
        await expect(page.getByText("Casey", { exact: true })).toBeVisible();
        expect(joins()).toBe(2);
      } else {
        await button(voter, "Back").click();
        await expect(voter).toHaveURL(/\/$/);
        expect(joins()).toBe(1);
      }
    } finally {
      await guest.close();
    }
  });
}

test("a lost first join retries on the next connection without a snapshot", async ({ page }) => {
  const joins = await interceptFirst(page, "join_room", "drop");
  await create(page);
  // Reload enters through the invitation URL with a remembered name and no snapshot.
  await page.reload();
  await expect.poll(joins).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.getByText("Offline", { exact: true }).first()).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(button(page, "3")).toBeEnabled();
  expect(joins()).toBe(2);
});

test("a dropped creation releases the form without automatic resubmission", async ({ page }) => {
  const creates = await interceptFirst(page, "create_room", "drop");
  await page.goto("/");
  await page.getByLabel("Display name").fill("Ada");
  await button(page, "Create room").click();
  await expect(page.getByText(/No reply from the server/)).toBeVisible({ timeout: 12000 });
  await expect(button(page, "Create room")).toBeEnabled();
  expect(creates()).toBe(1);
});

for (const report of ["round", "session"]) {
  test(`${report} report retains keyboard focus when another participant leaves`, async ({
    page,
    browser,
  }) => {
    const guest = await browser.newContext({ storageState: await page.context().storageState() });
    try {
      await create(page);
      const voter = await guest.newPage();
      await join(voter, page.url());
      await button(page, "3").click();
      await expect(button(page, "3")).toHaveAttribute("aria-pressed", "true");
      await button(page, "Reveal votes").click();
      const trigger = button(page, `View ${report} report`);
      await trigger.click();
      const dialog = page.getByRole("dialog");
      const csv = dialog.getByRole("button", { name: "Export CSV" });
      await csv.focus();
      await voter.locator(".topbar__leave-button").click();
      await expect(voter).toHaveURL(/\/$/);
      await expect(page.locator(".participant-card").filter({ hasText: "Casey" })).toHaveCount(0);
      await expect(csv).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    } finally {
      await guest.close();
    }
  });
}

test("the default timer stays hidden until used and Tab preserves a paused countdown", async ({ page }) => {
  await create(page);
  const strip = page.locator(".timer-strip");
  await expect(strip).toHaveCount(0);
  await button(page, "Start").click();
  await expect(strip.locator(".timer-strip__value")).toHaveText(/00:0[1-9]/);
  await button(page, "Pause").click();
  await expect(strip).toContainText("Paused");
  const value = await strip.locator(".timer-strip__value").innerText();
  await page.getByRole("textbox", { name: "Minutes", exact: true }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await button(page, "3").click();
  await expect(button(page, "3")).toHaveAttribute("aria-pressed", "true");
  await expect(strip).toContainText("Paused");
  await expect(strip.locator(".timer-strip__value")).toHaveText(value);
  await button(page, "Reveal votes").click();
  await button(page, "Next round").click();
  await expect(button(page, "3")).toBeEnabled();
  await expect(strip).toHaveCount(0);
});

test("a narrow reveal leads with the outcome and shows the whole vote split before scrolling", async ({
  page,
  browser,
}) => {
  const viewport = { width: 375, height: 667 };
  await page.setViewportSize(viewport);
  const guest = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport,
    reducedMotion: "reduce",
  });
  try {
    await page.goto("/");
    await page.getByLabel("Display name").fill("Ada");
    await page.getByLabel("Deck", { exact: true }).selectOption("fibonacci");
    await button(page, "Create room").click();
    await expect(button(page, "21")).toBeEnabled();
    const voter = await guest.newPage();
    await join(voter, page.url(), "21");
    await button(page, "5").click();
    await button(voter, "21").click();
    await expect(button(voter, "21")).toHaveAttribute("aria-pressed", "true");
    await button(page, "Reveal votes").click();
    for (const user of [voter, page]) {
      const outcome = user.locator(".results-panel__header");
      await expect(outcome).toContainText("No consensus");
      await expect(outcome).toBeInViewport({ ratio: 0.99 });
      const controls = user.locator(user === page ? ".round-action-bar" : ".round-action-bar__hint");
      await expect(controls).toBeVisible();
      expect(await controls.evaluate((node) => node.getBoundingClientRect().top)).toBeGreaterThan(
        await outcome.evaluate((node) => node.getBoundingClientRect().bottom)
      );
      const summary = user.locator(".distribution-summary");
      await expect(summary.locator("dt")).toHaveText(["5", "21"]);
      await expect(summary.locator("dd")).toHaveText(["× 1", "× 1"]);
      const chart = user.locator(".distribution-chart-scroll");
      await expect(user.getByText(/Scroll sideways/)).toBeVisible();
      expect(await chart.evaluate((el) => el.scrollLeft)).toBe(0);
      expect(await user.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        viewport.width
      );
      await user.screenshot({
        path: test.info().outputPath(user === page ? "moderator.png" : "voter.png"),
      });
      const { violations } = await new AxeBuilder({ page: user }).include(".results-panel").analyze();
      expect(violations.map((v) => [v.id, v.nodes.map((node) => node.target)])).toEqual([]);
      await summary.scrollIntoViewIfNeeded();
      await expect(summary).toBeInViewport({ ratio: 0.99 });
    }
    await expect(button(voter, "Next round")).toHaveCount(0);
    await expect(button(voter, "Re-open voting")).toHaveCount(0);
    await voter.setViewportSize({ width: 1440, height: 900 });
    await expect(voter.getByText(/Scroll sideways/)).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

for (const [locale, mode, name, code] of [
  ["en", "Join room", "Display name", "Room code"],
  ["de", "Raum beitreten", "Anzeigename", "Raumcode"],
]) {
  test(`mobile room entry in ${locale} shows the code without deck setup`, async ({ page, browser }) => {
    const guest = await browser.newContext({
      locale,
      storageState: await page.context().storageState(),
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    try {
      await create(page);
      const voter = await guest.newPage();
      if (locale === "de") await voter.addInitScript(() => localStorage.setItem("yasp.displayName", "Casey"));
      await voter.goto("/");
      const joinChoice = voter.getByText(mode, { exact: true });
      await expect(joinChoice).toBeInViewport({ ratio: 0.99 });
      await joinChoice.click();
      if (locale === "en") await voter.getByLabel(name).fill("Casey");
      await expect(voter.getByLabel(name)).toHaveValue("Casey");
      await expect(voter.locator("#deck-select")).toHaveCount(0);
      await expect(voter.getByLabel(code)).toBeInViewport({ ratio: 0.99 });
      await expect(button(voter, mode)).toBeInViewport({ ratio: 0.99 });
      await voter.getByLabel(code).fill(page.url().split("/r/")[1].toLowerCase());
      await voter.screenshot({ path: test.info().outputPath("join.png") });
      await button(voter, mode).click();
      await expect(voter).toHaveURL(page.url());
      await expect(page.getByText("Casey", { exact: true })).toBeVisible();
    } finally {
      await guest.close();
    }
  });
}

for (const labels of [
  {
    locale: "en",
    create: "Create room",
    name: "Display name",
    controls: "Moderator controls",
    preferences: /Open session preferences/,
    volume: "Music volume",
    track: "Track stories",
    reveal: "Reveal votes",
  },
  {
    locale: "de",
    create: "Raum erstellen",
    name: "Anzeigename",
    controls: "Moderator-Steuerung",
    preferences: /Sitzungseinstellungen öffnen/,
    volume: "Musiklautstärke",
    track: "Storys verfolgen",
    reveal: "Stimmen aufdecken",
  },
]) {
  test(`mobile settings in ${labels.locale} expose volume and moderator controls across reveal`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addInitScript((locale) => localStorage.setItem("yasp.locale", locale), labels.locale);
    await page.goto("/");
    await page.getByLabel(labels.name).fill("Ada");
    await button(page, labels.create).click();
    const settings = page.getByRole("button", { name: labels.preferences });
    const controls = button(page, labels.controls);
    for (const phase of ["voting", "revealed"]) {
      await expect(settings.locator(".room-utility__preferences-icon")).toBeInViewport();
      await expect(controls).toBeInViewport();
      await checkRoomCodeFits(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      await page.screenshot({ path: testInfo.outputPath(phase + ".png") });
      await settings.click();
      const volume = page.getByRole("dialog").getByRole("slider", { name: labels.volume });
      await expect(volume).toBeInViewport();
      await volume.press("Home");
      await volume.press("ArrowRight");
      await expect(volume).toHaveValue("0.05");
      await page.keyboard.press("Escape");
      await controls.click();
      const drawer = page.getByRole("dialog", { name: labels.controls });
      await hitTest(drawer.getByText(labels.track, { exact: true }));
      await page.keyboard.press("Escape");
      await expect(controls).toBeFocused();
      if (phase === "voting") {
        await button(page, "3").click();
        await button(page, labels.reveal).click();
        await expect(page.locator(".results-panel")).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, 0));
      }
    }
  });
}

test("German room entry uses translated server failures", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("yasp.locale", "de"));
  await page.goto("/");
  await page.getByLabel("Anzeigename").fill("Ada");
  await page.getByText("Raum beitreten", { exact: true }).click();
  await page.getByLabel("Raumcode").fill("ZZZZZZ");
  await button(page, "Raum beitreten").click();
  await expect(page.getByText("Räume sind temporär. Dieser Raum existiert nicht mehr.")).toBeVisible();
  await expect(page.getByText("Room not found")).toHaveCount(0);
});

test("room options follow live permissions and apply changes to both tabs", async ({ page, browser }) => {
  const guest = await browser.newContext({
    storageState: await page.context().storageState(),
    reducedMotion: "reduce",
    viewport: { width: 375, height: 667 },
  });
  try {
    await create(page);
    const voter = await guest.newPage();
    await join(voter, page.url());
    await button(voter, "100").click();
    await preferences(voter).click();
    const panel = voter.getByRole("dialog", { name: "Session preferences" });
    await panel.getByText("Your room options").click();
    const deck = panel.getByRole("combobox", { name: "Deck", exact: true });
    const role = panel.getByRole("combobox", { name: "Role", exact: true });
    const name = panel.getByRole("textbox", { name: "Display name" });
    await expect(deck).toHaveCount(0);
    await name.fill("Bea");
    await button(voter, "Save name").click();
    await expect(page.getByText("Bea", { exact: true })).toBeVisible();
    await role.selectOption("spectator");
    await expect(button(voter, "Switch role")).toHaveAccessibleDescription(/removes your vote/);
    await button(voter, "Switch role").click();
    await expect(button(voter, "100")).toBeDisabled();
    await role.selectOption("voter");
    await button(voter, "Switch role").click();
    await expect(button(voter, "100")).toBeEnabled();
    await voter.keyboard.press("Escape");
    await button(voter, "100").click();
    await expect(button(voter, "100")).toHaveAttribute("aria-pressed", "true");
    await preferences(voter).click();
    await panel.getByText("Your room options").click();

    await button(page, "Moderator controls").click();
    const drawer = page.getByRole("dialog", { name: "Moderator controls" });
    await drawer.getByRole("button", { name: /Room settings/ }).click();
    await drawer.getByRole("combobox", { name: /Deck changes/ }).selectOption("anyone");
    await expect(deck).toBeEnabled();
    await drawer.getByRole("checkbox", { name: "Allow name changes" }).click();
    await expect(name).toHaveCount(0);
    await drawer.getByRole("checkbox", { name: "Allow role switching" }).click();
    await expect(role).toHaveCount(0);
    await page.keyboard.press("Escape");
    await deck.selectOption("fibonacci");
    await expect(button(voter, "Change deck")).toHaveAccessibleDescription(/clears everyone/);
    await expect(button(voter, "100")).toHaveAttribute("aria-pressed", "true");
    await button(voter, "Change deck").click();
    await expect(button(page, "21")).toBeEnabled();
    await expect(button(voter, "100")).toHaveCount(0);
    await voter.keyboard.press("Escape");
    await voter.reload();
    await expect(button(voter, "21")).toBeEnabled();
    await expect(page.getByText("Bea", { exact: true })).toBeVisible();
  } finally {
    await guest.close();
  }
});

test("one Beep reaches each enabled tab even before the timer strip appears", async ({ page, browser }) => {
  const options = { storageState: await page.context().storageState(), reducedMotion: "reduce" as const };
  const listener = await browser.newContext(options);
  const silent = await browser.newContext(options);
  try {
    for (const context of [page.context(), listener, silent]) {
      await context.addInitScript((muted) => {
        if (muted) localStorage.removeItem("yasp-arcade-sound");
        else localStorage.setItem("yasp.timerSoundEnabled", "1");
        // Count the first oscillator of each Beep without replacing Web Audio playback.
        window.AudioContext = class extends AudioContext {
          override createOscillator() {
            const oscillator = super.createOscillator();
            const schedule = oscillator.frequency.setValueAtTime.bind(oscillator.frequency);
            oscillator.frequency.setValueAtTime = (value, time) => {
              if (value === 554) performance.mark("timer-beep");
              return schedule(value, time);
            };
            return oscillator;
          }
        };
      }, context === silent);
    }
    await create(page);
    const voter = await listener.newPage();
    const muted = await silent.newPage();
    await join(voter, page.url());
    await muted.goto(page.url());
    await button(muted, "Start quiet").click();
    await muted.getByLabel("Display name").fill("Lee");
    await button(muted, "Join room").click();
    await expect(button(muted, "3")).toBeEnabled();
    await preferences(muted).click();
    await expect(button(muted, "Sound off")).toHaveAttribute("aria-pressed", "false");
    await muted.keyboard.press("Escape");
    await button(page, "3").click();
    await button(page, "Beep").click();
    const beeps = (tab: Page) => tab.evaluate(() => performance.getEntriesByName("timer-beep").length);
    await expect.poll(() => beeps(voter)).toBe(1);
    await expect.poll(() => beeps(page)).toBe(1);
    await expect(voter.locator(".timer-strip")).toHaveCount(0);
    await button(page, "Moderator controls").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await button(page, "Reveal votes").click();
    await expect(muted.locator(".results-panel")).toBeVisible();
    await expect(voter.locator(".results-panel")).toBeVisible();
    expect(await beeps(muted)).toBe(0);
    expect(await beeps(voter)).toBe(1);
    expect(await beeps(page)).toBe(1);
  } finally {
    await listener.close();
    await silent.close();
  }
});

test("Effects Off skips the round wipe without a reduced-motion override", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("yasp-arcade-effects", "off"));
  await create(page);
  await expect(page.locator("html")).toHaveAttribute("data-fx", "off");
  await button(page, "3").click();
  await button(page, "Reveal votes").click();
  await page.evaluate(() => {
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "round-card-wipe") performance.mark("round-wipe");
    });
  });
  await button(page, "Next round").click();
  await expect(page.getByRole("heading", { name: "Round 2", exact: true })).toBeVisible();
  await expect(page.locator(".round-card")).toHaveCount(0);
  expect(await page.evaluate(() => performance.getEntriesByName("round-wipe").length)).toBe(0);
});

function observeRoomTraffic(page: Page) {
  const isRoomSocket = roomSocketMatcher();
  const connections: string[][] = [];
  const reports: number[] = [];
  page.on("websocket", (socket) => {
    if (!isRoomSocket(new URL(socket.url()))) return;
    const membership: string[] = [];
    connections.push(membership);
    socket.on("framesent", ({ payload }) => {
      if (typeof payload !== "string") return;
      const command = /^42\d*\["(create_room|join_room|leave_room)",/.exec(payload)?.[1];
      if (command) membership.push(command);
    });
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string" || !payload.startsWith('42["room_state",')) return;
      const [, update] = JSON.parse(payload.slice(2)) as [string, { sessionRounds?: unknown[] }];
      if (update.sessionRounds) reports.push(update.sessionRounds.length);
    });
  });
  return { connections, reports };
}

test("creation, code entry and reload use one socket and one entry command per arrival", async ({
  page,
  browser,
}) => {
  const guest = await browser.newContext({
    storageState: await page.context().storageState(),
    reducedMotion: "reduce",
  });
  try {
    const host = observeRoomTraffic(page);
    await create(page);
    const voter = await guest.newPage();
    const visitor = observeRoomTraffic(voter);
    await voter.goto("/");
    await voter.getByText("Join room", { exact: true }).click();
    await voter.getByLabel("Display name").fill("Bea");
    await voter.getByLabel("Room code").fill(page.url().split("/r/")[1]);
    await button(voter, "Join room").click();
    await button(voter, "3").click();
    await expect(button(voter, "3")).toHaveAttribute("aria-pressed", "true");
    await button(page, "8").click();
    await expect(button(page, "8")).toHaveAttribute("aria-pressed", "true");
    expect(host.connections).toEqual([["create_room"]]);
    expect(visitor.connections).toEqual([["join_room"]]);
    expect(host.reports).toEqual([]);
    expect(visitor.reports).toEqual([]);

    await button(page, "Reveal votes").click();
    await expect(voter.locator(".results-panel")).toBeVisible();
    await button(page, "or re-open voting").click();
    await expect(button(voter, "3")).toHaveAttribute("aria-pressed", "true");
    await button(voter, "8").click();
    await expect(button(voter, "8")).toHaveAttribute("aria-pressed", "true");
    await button(page, "Reveal votes").click();
    await expect(voter.locator(".results-panel")).toBeVisible();
    await button(page, "Next round").click();
    await expect(button(voter, "3")).toBeEnabled();
    await button(voter, "3").click();
    await expect(button(voter, "3")).toHaveAttribute("aria-pressed", "true");
    await button(page, "Reveal votes").click();
    await expect(voter.locator(".results-panel")).toBeVisible();
    await expect(button(page, "View session report")).toBeVisible();
    await expect.poll(() => host.reports).toEqual([1, 0, 1, 2]);
    await expect.poll(() => visitor.reports).toEqual([1, 0, 1, 2]);
    await voter.reload();
    await button(voter, "View session summary").click();
    const report = voter.getByRole("dialog");
    await expect(report).toContainText("2 completed rounds");
    const rows = report.getByRole("row").filter({ hasText: "Bea" });
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText("8");
    await expect(rows.last()).toContainText("3");
    expect(visitor.connections).toEqual([["join_room"], ["join_room"]]);
    expect(visitor.reports).toEqual([1, 0, 1, 2]);
    await voter.keyboard.press("Escape");
    await voter.locator(".topbar__leave-button").click();
    await expect(voter).toHaveURL(/\/$/);
    await expect(page.getByText("Bea", { exact: true })).toHaveCount(0);
    await button(voter, "Create room").click();
    await expect(button(voter, "3")).toBeEnabled();
    await expect(button(voter, "Moderator controls")).toBeVisible();
    await expect(button(voter, "3")).toHaveAttribute("aria-pressed", "false");
    expect(visitor.connections).toEqual([["join_room"], ["join_room", "leave_room"], ["create_room"]]);
    expect(host.connections).toEqual([["create_room"]]);
  } finally {
    await guest.close();
  }
});

test("Back and Forward release the previous socket and restore the confirmed ballot", async ({ page }) => {
  const traffic = observeRoomTraffic(page);
  await create(page);
  await button(page, "3").click();
  await expect(button(page, "3")).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(page.getByLabel("Display name")).toBeVisible();
  await expect(button(page, "Create room")).toBeEnabled();
  await page.goForward();
  await expect(button(page, "3")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Moderator controls")).toBeEnabled();
  expect(traffic.connections).toEqual([["create_room"], [], ["join_room"]]);
});
