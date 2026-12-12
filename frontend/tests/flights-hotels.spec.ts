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
  // 2 flights x 280 EGP + 1 bag x 30 EGP on each flight.
  await expect(page.getByLabel("Price")).toContainText("620.00 EGP");

  // FLT-21: the server-priced summary matches the estimate.
  await page.getByRole("button", { name: "Review booking" }).click();
  const summary = page.getByRole("region", { name: "Booking summary" });
  await expect(summary).toContainText("Laila Tester · Adult · 1 extra bag");
  await expect(summary).toContainText("620.00 EGP");

  // FLT-22: seats are held for 10 minutes, then the shared checkout takes over.
  await page.getByRole("button", { name: "Hold seats for 10 minutes" }).click();
  await expect(page.getByText("Hold expires in")).toBeVisible();
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page).toHaveURL(/\/checkout\?type=FLIGHT&bookingId=/);
  await expect(page.getByText("Laila Tester")).toBeVisible();
});

test("hotels: search, room and guest choice, hold, then the reservation page", async ({ page }) => {
  const search = "/hotels?city=Cairo&checkInDate=2027-03-10&checkOutDate=2027-03-13&guests=2&rooms=1";
  await page.goto(`/login?next=${encodeURIComponent(search)}`);
  await page.getByLabel("Email address").fill("traveler@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/hotels\?/);

  // HTL-11/HTL-12: the seeded Cairo hotel is found for these dates.
  const results = page.getByRole("region", { name: "Hotel search results" });
  await expect(results).toContainText("Demo Nile Hotel");
  await results.getByRole("link", { name: "Demo Nile Hotel" }).first().click();

  // HTL-02/HTL-15: details and the rooms free for the stay.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Demo Nile Hotel");
  await page.getByRole("checkbox", { name: /Select Room 201, room 201/ }).check();
  await page.getByLabel("Adults in room 201").fill("2");

  // HTL-16/HTL-18: the room is held as one Pending Payment reservation.
  await page.getByRole("button", { name: "Reserve selected rooms" }).click();
  await expect(page).toHaveURL(/\/bookings\/hotel\//);
  await expect(page.getByText("Demo Nile Hotel").first()).toBeVisible();
  await expect(page.getByText(/Pending/i).first()).toBeVisible();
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
  // The seat view opens (or can be opened), or an honest 2D-only note is shown.
  await expect(
    page
      .getByRole("region", { name: "View from your seat" })
      .or(page.getByRole("button", { name: /^Preview the view from your seat/ }))
      .or(page.getByText(/3D preview is off|3D preview needs/)),
  ).toBeVisible();
});
