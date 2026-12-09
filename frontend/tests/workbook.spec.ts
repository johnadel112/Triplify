import { expect, test, type Page } from "@playwright/test";

// Workbook compliance flows. Accounts come from tests/backend-server.cjs.
const password = "Disposable12345"; // Only valid in the disposable test database.

async function login(page: Page, email: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

test("FLT-12(b): an infant pays 10% of the fare and types must match ages", async ({ page }) => {
  await login(page, "traveler@example.test", "/flights?origin=CAI&destination=FRA&date=2027-06-10&adults=1&infants=1");
  const outbound = page.getByRole("article", { name: "Flight DX201" });
  await outbound.getByRole("button", { name: /Choose|Select|Book/ }).first().click();
  const next = page.getByRole("button", { name: "Continue to passengers" });
  if (await next.isVisible()) await next.click();
  await page.waitForURL(/\/flights\/book\?/);

  const adult = page.getByRole("group", { name: /Passenger 1 · Adult/ });
  const infant = page.getByRole("group", { name: /Passenger 2 · Infant/ });
  await adult.getByLabel("First name").fill("Nour");
  await adult.getByLabel("Last name").fill("Parent");
  await adult.getByLabel("Date of birth").fill("1990-04-04");
  await adult.getByLabel("Passport or ID number").fill("E2E54321");
  await infant.getByLabel("First name").fill("Zein");
  await infant.getByLabel("Last name").fill("Parent");
  await infant.getByLabel("Passport or ID number").fill("E2E54322");

  // Three years old on the travel date is a child, not an infant.
  await infant.getByLabel("Date of birth").fill("2024-01-01");
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(infant.getByText("Infants are under 2 on the travel date.")).toBeVisible();

  await infant.getByLabel("Date of birth").fill("2026-08-01");
  // $280 for the adult and 10% ($28) for the infant.
  const price = page.getByLabel("Price");
  await expect(price).toContainText("1 × Infant at $28.00");
  await expect(price).toContainText("$308.00");

  await page.getByRole("button", { name: "Review booking" }).click();
  const summary = page.getByRole("region", { name: "Booking summary" });
  await expect(summary).toContainText("1 × Infant at $28.00");
  await expect(summary).toContainText("$308.00");
});

test("ITN-05: the editor disables Add day at 60 days", async ({ page }) => {
  test.setTimeout(120_000);
  await login(page, "traveler@example.test", "/account/itineraries");
  // Build the trip through the API with the signed-in session, then check the editor.
  const id = await page.evaluate(async () => {
    const headers = { "Content-Type": "application/json", "X-Triplify-CSRF": "1" };
    const created = await fetch("/api/itineraries", {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({ title: "Sixty days", countries: ["EG"], startDate: "2027-03-01" }),
    }).then((r) => r.json());
    const tripId = String(created._id ?? created.id);
    for (let i = 0; i < 60; i++) {
      await fetch(`/api/itineraries/${tripId}/days`, {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({ cityCode: "cairo" }),
      });
    }
    return tripId;
  });

  await page.goto(`/account/itineraries/${id}`);
  await expect(page.getByText("This itinerary has reached the 60-day limit.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add day", exact: true })).toBeDisabled();
});

test("Part A 4: travelers can report a hotel review and a public itinerary", async ({ page }) => {
  await login(page, "traveler@example.test", "/hotels?city=Cairo&checkInDate=2027-03-10&checkOutDate=2027-03-13&guests=2&rooms=1");
  const results = page.getByRole("region", { name: "Hotel search results" });
  await results.getByRole("link", { name: "Demo Nile Hotel" }).first().click();
  const review = page.locator("article.hotel-review", { hasText: "Lovely Nile view" });
  await review.getByRole("button", { name: "Report review" }).click();
  const dialog = page.getByRole("dialog", { name: "Report review" });
  await dialog.getByLabel("Reason").fill("Contains a phone number for off-site booking.");
  await dialog.getByRole("button", { name: "Submit report" }).click();
  await expect(dialog.getByText(/Report submitted/)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();

  const found = await page.evaluate(async () => {
    const res = await fetch("/api/itineraries/public/search?q=Frankfurt", { credentials: "include" });
    return res.json();
  });
  const trip = (found.items ?? found.data ?? []).find(
    (item: { title: string }) => item.title === "Bonus public Frankfurt weekend",
  );
  expect(trip).toBeTruthy();
  await page.goto(`/itineraries/${trip._id ?? trip.id}`);
  await page.getByRole("button", { name: "Report itinerary" }).click();
  const tripDialog = page.getByRole("dialog", { name: "Report itinerary" });
  await tripDialog.getByLabel("Reason").fill("Copied from another traveler without credit.");
  await tripDialog.getByRole("button", { name: "Submit report" }).click();
  await expect(tripDialog.getByText(/Report submitted/)).toBeVisible();

  // A second report of the same itinerary is recognised.
  await tripDialog.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Report itinerary" }).click();
  await page.getByLabel("Reason").fill("Again.");
  await page.getByRole("button", { name: "Submit report" }).click();
  await expect(page.getByText("You have already reported this item.")).toBeVisible();
});
