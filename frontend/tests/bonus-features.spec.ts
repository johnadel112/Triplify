import { test, expect, type Page } from "@playwright/test";

// Accounts and records are seeded by tests/backend-server.cjs for these flows only.
const password = "Disposable12345"; // Only valid in the disposable test database.

async function login(page: Page, email: string, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

test.describe("email verification and recovery (ACC-02, ACC-07)", () => {
  test("login links to recovery and the request is answered generically", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await page.getByLabel("Email address").fill("nobody@example.test");
    await page.getByRole("button", { name: "Send recovery link" }).click();
    await expect(page.getByRole("status")).toContainText("Check your inbox");
  });

  test("reset and verify pages read the fragment token and handle bad links", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByRole("heading", { name: "This link is not valid." })).toBeVisible();

    const token = "a".repeat(43);
    await page.goto(`/reset-password#token=${token}`);
    await expect(page.getByRole("heading", { name: "Choose a new password." })).toBeVisible();
    // The token leaves the address bar once read.
    await expect.poll(() => new URL(page.url()).hash).toBe("");
    await page.getByRole("textbox", { name: "New password", exact: true }).fill("NewPassword123");
    await page.getByRole("textbox", { name: "Confirm new password" }).fill("NewPassword123");
    await page.getByRole("button", { name: /reset|save|update/i }).click();
    await expect(page.getByRole("alert").first()).toBeVisible();

    await page.goto(`/verify-email#token=${token}`);
    await expect(page.getByRole("heading", { name: "We could not verify this link." })).toBeVisible();
  });

  test("account shows verification status, resend and the email preference", async ({ page }) => {
    await login(page, "bonus-traveler@example.test", "/account");
    await expect(page.getByText("Not verified")).toBeVisible();
    await page.getByRole("button", { name: "Resend verification email" }).click();
    await expect(page.getByRole("status").filter({ hasText: /verification|link|sent/i }).first()).toBeVisible();

    await page.goto("/account/settings");
    const toggle = page.getByLabel("Email me about my bookings and account");
    const before = await toggle.isChecked();
    await toggle.click();
    await expect(toggle).toBeChecked({ checked: !before });
    await page.reload();
    await expect(page.getByLabel("Email me about my bookings and account")).toBeChecked({ checked: !before });
  });
});

test("traveler changes a confirmed booking to a same-fare flight (FLT-27)", async ({ page }) => {
  await login(page, "bonus-traveler@example.test", "/bookings");
  await page.getByRole("link", { name: "View details" }).first().click();
  await page.waitForURL(/\/bookings\/flight\//);
  await page.getByRole("button", { name: "Change flight" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Departure date").fill("2027-07-03");
  await dialog.getByRole("button", { name: "Find flights" }).click();
  const option = dialog.locator("label.change-option", { hasText: "DX122" });
  await expect(option).toContainText("Same fare");
  await page.screenshot({ path: "test-results/bonus-change-flight.png", fullPage: true });
  await option.getByRole("radio").check();
  await dialog.getByRole("button", { name: "Review change" }).click();
  await dialog.getByRole("button", { name: "Confirm change" }).click();
  await expect(page.getByRole("status").filter({ hasText: "now uses DX122" })).toBeVisible();
});

test("airline moderator publishes a seat map (FLT-28)", async ({ page }) => {
  await login(page, "airline-mod@example.test", "/dashboard/airline/flights/000000000000000000000301");
  await expect(page.getByRole("heading", { name: "Seat maps" })).toBeVisible();
  const business = page.locator("section.seat-map-cabin", { hasText: "Business" });
  await business.getByRole("button", { name: "Create seat map" }).click();
  await business.getByLabel("Seat labels").fill("1A 1C 1D");
  await expect(business.getByText("This cabin has 4 seats; the map lists 3.")).toBeVisible();
  await expect(business.getByRole("button", { name: "Save seat map" })).toBeDisabled();
  await business.getByRole("button", { name: "Generate 4 seats" }).click();
  await business.getByRole("button", { name: "Save seat map" }).click();
  await expect(business.getByText("Business seat map saved.")).toBeVisible();
  await expect(business.getByText("4 seats mapped")).toBeVisible();

  // Economy starts after the business rows and cannot reuse their labels.
  const economy = page.locator("section.seat-map-cabin", { hasText: "Economy" });
  await economy.getByRole("button", { name: "Create seat map" }).click();
  await economy.getByLabel("Seat labels").fill("1A 2A 3A 4A 5A 6A 7A 8A 9A 10A 11A 12A");
  await expect(economy.getByText(/Already used in Business: 1A/)).toBeVisible();
  await economy.getByRole("button", { name: "Generate 12 seats" }).click();
  await economy.getByRole("button", { name: "Save seat map" }).click();
  await expect(economy.getByText("Economy seat map saved.")).toBeVisible();
  await page.screenshot({ path: "test-results/bonus-seat-map.png", fullPage: true });
});

test("hotel moderator replies to, edits and deletes a review reply (HTL-26)", async ({ page }) => {
  await login(page, "hotel-mod@example.test", "/dashboard/hotel/reviews");
  await expect(page.getByRole("heading", { name: "Reviews", exact: true })).toBeVisible();
  const review = page.locator("li.moderator-review", { hasText: "Lovely Nile view" });
  await review.getByRole("button", { name: "Reply", exact: true }).click();
  await review.getByRole("button", { name: "Publish reply" }).click();
  await expect(review.getByText("Write a reply before saving.")).toBeVisible();
  await review.getByLabel("Your reply").fill("Thank you, we are speeding up check-in.");
  await review.getByRole("button", { name: "Publish reply" }).click();
  await expect(review.getByText("Thank you, we are speeding up check-in.")).toBeVisible();

  await review.getByRole("button", { name: "Edit reply" }).click();
  await review.getByLabel("Edit your reply").fill("Thank you! Check-in is now faster.");
  await review.getByRole("button", { name: "Save changes" }).click();
  await expect(review.getByText("Thank you! Check-in is now faster.")).toBeVisible();
  await page.screenshot({ path: "test-results/bonus-review-reply.png", fullPage: true });

  await review.getByRole("button", { name: "Delete reply" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /confirm|delete/i }).last().click();
  await expect(review.getByRole("button", { name: "Reply", exact: true })).toBeVisible();
});

test("owner attaches and detaches a booking and downloads the PDF (ITN-27, ITN-28)", async ({ page }) => {
  await login(page, "bonus-traveler@example.test", "/account/itineraries");
  await page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "Bonus private trip" }) })
    .getByRole("link", { name: "Edit & plan" })
    .click();
  await page.waitForURL(/\/account\/itineraries\/[0-9a-f]{24}/);
  const section = page.locator("section.itinerary-bookings");
  await expect(section.getByText("No bookings attached yet.")).toBeVisible();
  const select = section.getByLabel("Attach a confirmed booking");
  const value = await select.locator("option", { hasText: "DEMO-CHANGE-01" }).getAttribute("value");
  await select.selectOption(value!);
  await section.getByRole("button", { name: "Attach" }).click();
  await expect(section.locator(".attached-bookings")).toContainText("DEMO-CHANGE-01");
  await page.screenshot({ path: "test-results/bonus-itinerary-bookings.png", fullPage: true });

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^itinerary-[0-9a-f]{24}\.pdf$/);

  await section.getByRole("button", { name: "Detach" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /confirm|detach/i }).last().click();
  await expect(section.getByText("No bookings attached yet.")).toBeVisible();
});

test("author links a public itinerary to a story and readers see the card (BLG-13)", async ({ page }) => {
  await login(page, "bonus-traveler@example.test", "/account/blog");
  await page.getByRole("link", { name: /edit/i }).first().click();
  await page.waitForURL(/\/account\/blog\/[0-9a-f]{24}\/edit/);
  const panel = page.locator("fieldset.blog-itinerary-link");
  const select = panel.getByLabel("Public itinerary");
  // Private itineraries are not offered.
  await expect(select.locator("option", { hasText: "Bonus private trip" })).toHaveCount(0);
  await select.selectOption({ label: "Bonus public Frankfurt weekend" });
  await panel.getByRole("button", { name: "Link itinerary" }).click();
  await expect(panel.getByText("Linked “Bonus public Frankfurt weekend”.")).toBeVisible();

  const postId = page.url().match(/blog\/([0-9a-f]{24})\/edit/)![1];
  await page.goto(`/blog/${postId}`);
  const card = page.getByRole("complementary", { name: "Linked itinerary" });
  await expect(card).toContainText("Bonus public Frankfurt weekend");
  await page.screenshot({ path: "test-results/bonus-blog-card.png", fullPage: true });
  await card.getByRole("link", { name: "View the itinerary" }).click();
  await expect(page).toHaveURL(/\/itineraries\/[0-9a-f]{24}$/);
  // Attached bookings stay private on the public page.
  await expect(page.getByText("DEMO-CHANGE-01")).toHaveCount(0);
});

test("traveler saves favourites and manages them (favourites)", async ({ page }) => {
  await login(page, "bonus-traveler@example.test", "/blog");
  await page.getByRole("link", { name: "Bonus Frankfurt story" }).first().click();
  const save = page.getByRole("button", { name: /Save Bonus Frankfurt story to favourites/ });
  await save.click();
  await expect(page.getByRole("button", { name: /Remove Bonus Frankfurt story from favourites/ })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: /Remove Bonus Frankfurt story from favourites/ })).toBeVisible();

  await page.goto("/account/favourites");
  await expect(page.getByRole("link", { name: "Bonus Frankfurt story" })).toBeVisible();
  await page.screenshot({ path: "test-results/bonus-favourites.png", fullPage: true });
  await page.getByRole("button", { name: "Remove" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: /confirm|remove/i }).last().click();
  await expect(page.getByText("Nothing saved yet.", { exact: false })).toBeVisible();
});

test("the heart is for travelers only", async ({ page }) => {
  await page.goto("/flights/000000000000000000000301");
  await expect(page.getByRole("link", { name: "Sign in to save" })).toBeVisible();
  await login(page, "admin@example.test", "/flights/000000000000000000000301");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /favourites/ })).toHaveCount(0);
});

test("admin analytics shows totals and revenue per currency", async ({ page }) => {
  await login(page, "admin@example.test", "/admin/analytics");
  await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
  await expect(page.locator(".stat-tile", { hasText: "Accounts" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Flight bookings by status" })).toBeVisible();
  await expect(page.getByRole("listitem", { name: /^Confirmed: \d+/ }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Revenue by currency" })).toBeVisible();
  await page.screenshot({ path: "test-results/bonus-analytics.png", fullPage: true });
});
