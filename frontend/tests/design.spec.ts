import { test, expect } from "@playwright/test";

test("editorial layouts load images without overflow at all requested widths", async ({
  page,
}) => {
  // Seven widths of the full home page (with its film and photo effects) take longer than the default.
  test.setTimeout(240000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    // The unchanged auth provider probes the HttpOnly session for signed-out visitors.
    if (
      /\/api\/auth\/(me|refresh)$/.test(message.location().url) &&
      message.text().includes("401")
    )
      return;
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    if (
      response.status() === 401 &&
      /\/api\/auth\/(me|refresh)$/.test(response.url())
    )
      return;
    errors.push(`${response.status()} ${response.url()}`);
  });
  for (const width of [1920, 1440, 1280, 1024, 768, 390, 375]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/");
    for (const img of await page.locator("main img").all()) {
      await img.scrollIntoViewIfNeeded();
      // Photos are lazy and moved by the camera effect; wait until each one has really loaded.
      await expect
        .poll(() => img.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0), {
          timeout: 15000,
        })
        .toBe(true);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({
      path: `test-results/refinement-${width}.png`,
      fullPage: true,
    });
    for (const route of ["/login", "/register"]) {
      await page.goto(route);
      await expect(page.locator("form h1")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      if (width < 760) await expect(page.locator(".auth-story")).toBeHidden();
    }
  }
  expect(errors).toEqual([]);
});

test("discovery links, keyboard tabs and editorial dialog are functional", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  // "Flights" scrolls to the home search; "Hotels" now opens the /hotels page.
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Flights", exact: true })
    .click();
  await expect(page.getByRole("tab", { name: "Flights" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.getByRole("tab", { name: "Flights" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Hotels" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Flights" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Flights" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page
    .locator(".hero-copy")
    .getByRole("link", { name: "Explore destinations" })
    .click();
  await expect(page).toHaveURL(/#destinations$/);
  const discovery = page.getByRole("button", {
    name: "Discover Santorini",
    exact: true,
  });
  await discovery.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(discovery).toBeFocused();
  await page.goto("/login");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Hotels", exact: true })
    .click();
  await expect(page).toHaveURL(/\/hotels$/);
});
