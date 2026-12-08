import { expect, test, type Page } from "@playwright/test";

const password = "Disposable12345";

async function signIn(page: Page, email: string) {
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("flights: round-trip search, guest sign-in, passengers and baggage, summary, hold and checkout", async ({ page }) => {
  await page.goto("/flights?origin=CAI&destination=FRA&date=2027-06-10&returnDate=2027-06-17");
  const outbound = page.getByRole("article", { name: "Flight DX201" });
  const back = page.getByRole("article", { name: "Flight DX202" });
  await expect(outbound).toContainText("Demo Airline");
  // GEN-06: local times (Cairo UTC+3 in summer, Frankfurt UTC+2).
  await expect(outbound).toContainText("11:00");
  await expect(outbound).toContainText("14:20");
  await outbound.getByRole("button", { name: "Choose outbound" }).click();
  await back.getByRole("button", { name: "Choose return" }).click();
  await page.getByRole("button", { name: "Continue to passengers" }).click();

  // ACC-10: a guest signs in and returns to the same selection.
  await signIn(page, "traveler@example.test");
  await expect(page).toHaveURL(/\/flights\/book\?.*out=.*ret=/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("CAI → FRA → CAI");

  // FLT-19: required fields are checked before anything is sent.
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(page.getByText("First name is required.")).toBeVisible();
  await page.getByLabel("First name").fill("Laila");
  await page.getByLabel("Last name").fill("Tester");
  await page.getByLabel("Date of birth").fill("1994-02-03");
  await page.getByLabel("Passport or ID number").fill("E2E12345");
  await page.getByLabel(/Extra bags/).selectOption("1");
  // 2 flights x $280 + 1 bag x $30 on each flight.
  await expect(page.getByLabel("Price")).toContainText("$620.00");

  // FLT-21: the server-priced summary matches the estimate.
  await page.getByRole("button", { name: "Review booking" }).click();
  const summary = page.getByRole("region", { name: "Booking summary" });
  await expect(summary).toContainText("Laila Tester · Adult · 1 extra bag");
  await expect(summary).toContainText("$620.00");

  // FLT-22: seats are held for 10 minutes, then the shared checkout takes over.
  await page.getByRole("button", { name: "Hold seats for 10 minutes" }).click();
  await expect(page.getByText("Hold expires in")).toBeVisible();
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page).toHaveURL(/\/checkout\?type=FLIGHT&bookingId=/);
  await expect(page.getByText("Laila Tester")).toBeVisible();
});

test("hotels: search, room and guest choice, guest sign-in, hold and checkout", async ({ page }) => {
  await page.goto("/hotels?city=Cairo&checkInDate=2027-03-10&checkOutDate=2027-03-13&guests=3");
  const card = page.getByRole("article", { name: "Demo Nile Hotel" });
  // HTL-11: with 3 guests in 1 room, only the family suite fits.
  await expect(card).toContainText("$220.00");
  await expect(card).toContainText("$660.00 USD for 3 nights");
  await card.getByRole("link", { name: "See rooms" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Demo Nile Hotel");
  await expect(page.getByText("Check-in from 15:00")).toBeVisible();
  const suite = page.locator(".hotel-room", { hasText: "Family suite" });
  await suite.getByRole("button", { name: "Select room" }).click();
  await suite.getByLabel("Adults").selectOption("2");
  await suite.getByLabel("Children").selectOption("1");
  await suite.getByLabel("Child 1 age").selectOption("6");
  await expect(page.getByRole("region", { name: "Your rooms" })).toContainText("$660.00");

  // ACC-10: the chosen room and guests survive the sign-in.
  await page.getByRole("button", { name: "Sign in to reserve" }).click();
  await signIn(page, "traveler@example.test");
  await expect(page).toHaveURL(/\/hotels\/.*sel=/);
  await expect(page.locator(".hotel-room.is-selected")).toContainText("Family suite");

  // HTL-16/HTL-18: the room is held, then the shared checkout shows it.
  await page.getByRole("button", { name: "Reserve and pay" }).click();
  await expect(page).toHaveURL(/\/checkout\?type=HOTEL&bookingId=/);
  await expect(page.getByText("Room 201 (Family suite)")).toBeVisible();
  await expect(page.getByText("2 adult(s), 1 child(ren)")).toBeVisible();
});

test("seat picker demo: window advisor, accessible keyboard seat map and preview option", async ({ page }) => {
  await page.goto("/flights/seats");
  await expect(page.getByRole("note").first()).toContainText(/Sit on the (left|right) \([AF]\): sunset/);
  const grid = page.getByRole("grid");
  await expect(grid.getByRole("button")).toHaveCount(180);
  await expect(page.getByRole("button", { name: /^Seat 10F, window, no window/ })).toBeVisible();

  // FLT-28: arrow keys move between seats; Enter chooses a free one.
  const start = grid.locator('button[tabindex="0"]');
  await start.focus();
  for (const key of ["ArrowDown", "ArrowDown", "ArrowDown"]) await page.keyboard.press(key);
  const free = grid.getByRole("button", { name: /available/ }).first();
  await free.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Selected \d+[A-F] \(1 of 1\)\.$/)).toBeVisible();
  // Either the 3D preview button or an honest 2D-only note is offered.
  await expect(
    page.getByRole("button", { name: "Preview the view from your seat (3D)" }).or(page.getByText(/3D preview/)),
  ).toBeVisible();
});
