import { test, expect, type Page } from "@playwright/test";
const password = "Disposable12345"; // Only valid in the disposable test database.
async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
test("homepage and mobile navigation are usable without overflow", async ({
  page,
}) => {
  // The home hero is scroll-driven; under reduced motion it is a still hero with its copy shown.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /Explore the world\.\s*Exceptionally\./,
    }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: "test-results/demo-homepage.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Menu", exact: true }),
  ).toHaveAttribute("aria-expanded", "false");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/demo-mobile.png",
    fullPage: true,
  });
});
test("registration, profile update, password change, logout, and confirmed deactivation", async ({
  page,
  context,
}) => {
  await page.goto("/register");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByText("Enter your name", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Full name").fill("Browser Traveler");
  await page.getByLabel("Email address").fill("browser@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page.getByRole("checkbox").check();
  await page.screenshot({
    path: "test-results/demo-registration.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page).toHaveURL(/registered=1/);
  await login(page, "browser@example.test");
  await expect(page).toHaveURL("/dashboard");
  const cookies = await context.cookies();
  expect(
    cookies
      .filter((cookie) => cookie.name.endsWith("_token"))
      .every((cookie) => cookie.httpOnly),
  ).toBe(true);
  await page.goto("/account/profile");
  await page.getByLabel("Full name").fill("Updated Traveler");
  await page.getByLabel("Preferred currency").selectOption("EUR");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toContainText("Profile saved");
  await page.reload();
  await expect(page.getByLabel("Full name")).toHaveValue("Updated Traveler");
  await page.screenshot({
    path: "test-results/demo-profile.png",
    fullPage: true,
  });
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();
  await page.goto("/account/security");
  await page.getByLabel("Current password", { exact: true }).fill(password);
  await page
    .getByLabel("New password", { exact: true })
    .fill("Replacement12345");
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("Replacement12345");
  await page.screenshot({
    path: "test-results/demo-security.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page).toHaveURL(/passwordChanged=1/);
  await page.getByLabel("Email address").fill("browser@example.test");
  await page.getByLabel("Password", { exact: true }).fill("Replacement12345");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/dashboard");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/login");
  await page.getByLabel("Email address").fill("browser@example.test");
  await page.getByLabel("Password", { exact: true }).fill("Replacement12345");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/dashboard");
  await page.goto("/account/settings");
  await page.getByRole("button", { name: "Deactivate my account" }).click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.getByRole("button", { name: "Deactivate my account" }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page).toHaveURL(/deactivated=1/);
});
test("real administration workflows and forced temporary-password change", async ({
  page,
}) => {
  await login(page, "admin@example.test");
  await expect(page).toHaveURL("/dashboard");
  await page.goto("/admin");
  await page.screenshot({
    path: "test-results/demo-admin.png",
    fullPage: true,
  });
  await page.goto("/admin/accounts");
  // Other specs add accounts, so find this one instead of assuming page 1.
  await page.getByLabel("Name or email").fill("traveler@example.test");
  await page.getByRole("button", { name: "Apply filters" }).click();
  const traveler = page
    .getByRole("row")
    .filter({ hasText: "traveler@example.test" })
    .filter({ hasText: "Demo Traveler" });
  await expect(traveler).toBeVisible();
  await page.screenshot({
    path: "test-results/demo-accounts.png",
    fullPage: true,
  });
  await traveler.getByRole("button", { name: "Suspend", exact: true }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(traveler).toContainText("SUSPENDED");
  await traveler
    .getByRole("button", { name: "Reactivate", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(traveler).toContainText("ACTIVE");
  await traveler.getByRole("button", { name: "Reset password" }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  const credential = await page.locator(".temporary-password").textContent();
  expect(credential).toBeTruthy();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.locator(".temporary-password")).toHaveCount(0);
  await page.goto("/admin/moderators");
  await page.getByLabel("Full name").fill("Demo Moderator");
  await page
    .getByLabel("Email", { exact: true })
    .fill("moderator@example.test");
  await page
    .getByLabel("Assigned provider ID")
    .fill("000000000000000000000201");
  await page.getByLabel("Temporary password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create moderator" }).click();
  await expect(page.getByRole("status")).toContainText("was created");
  await page.screenshot({
    path: "test-results/demo-moderators.png",
    fullPage: true,
  });
  await page.goto("/admin/providers");
  await page.getByLabel("Provider ID").fill("000000000000000000000201");
  await page.getByRole("button", { name: "Review action" }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("inactive");
  await page.getByLabel("Action", { exact: true }).selectOption("reactivate");
  await page.getByRole("button", { name: "Review action" }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("active");
  await page.goto("/admin/bookings");
  await expect(
    page.getByRole("cell", { name: "DEMO-INSPECT-01 FLIGHT" }),
  ).toBeVisible();
  await page.getByLabel("Booking type").selectOption("HOTEL");
  await page.getByRole("button", { name: "Apply filters" }).click();
  // The hotel filter hides flight bookings (hotel bookings made by earlier specs may be listed).
  await expect(page.getByRole("cell", { name: "DEMO-INSPECT-01 FLIGHT" })).toHaveCount(0);
  await expect(page.getByRole("cell", { name: /FLIGHT$/ })).toHaveCount(0);
  await page.goto("/admin/reports");
  await expect(
    page.getByText("Demonstration report for administrator review"),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/demo-reports.png",
    fullPage: true,
  });
  // Other specs file reports too; act on the seeded one.
  await page
    .getByRole("row")
    .filter({ hasText: "Demonstration report for administrator review" })
    .getByRole("button", { name: "hide", exact: true })
    .click();
  await page
    .getByLabel("Resolution notes")
    .fill("Reviewed in browser integration test");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(
    page.getByText("Moderation action completed.", { exact: true }),
  ).toBeVisible();
  await page.goto("/admin/audit-logs");
  // Earlier specs share this disposable database and may have hidden reports too.
  await expect(
    page.getByRole("cell", { name: /^REPORT_HIDE/ }).first(),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/demo-audit.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.goto("/login");
  await page.getByLabel("Email address").fill("traveler@example.test");
  await page.getByLabel("Password", { exact: true }).fill(credential!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/account/security");
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/account/security");
  await page.getByLabel("Current password", { exact: true }).fill(credential!);
  await page
    .getByLabel("New password", { exact: true })
    .fill("UpdatedTemporary123");
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("UpdatedTemporary123");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page).toHaveURL(/passwordChanged=1/);
});
test("failed, locked and suspended logins show errors", async ({ page }) => {
  for (const email of [
    "missing@example.test",
    "locked@example.test",
    "suspended@example.test",
  ]) {
    await login(page, email);
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL("/login");
  }
  await page.screenshot({
    path: "test-results/demo-login-error.png",
    fullPage: true,
  });
});

test("logout failure preserves access; session expiry clears protected views", async ({
  page,
}) => {
  await login(page, "admin@example.test");
  await expect(page).toHaveURL("/dashboard");
  await page.route("**/api/auth/logout", (route) =>
    route.fulfill({ status: 503, json: { message: "Unavailable" } }),
  );
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByText("Sign out failed. Please try again.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open administration" }),
  ).toBeVisible();
  await page.unroute("**/api/auth/logout");
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({ status: 401, json: { message: "Expired" } }),
  );
  await page.route("**/api/auth/refresh", (route) =>
    route.fulfill({ status: 401, json: { message: "Expired" } }),
  );
  await page.goto("/admin/accounts");
  await expect(page).toHaveURL(/\/login\?next=/);
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("admin errors, keyboard dialogs and mobile tables", async ({ page }) => {
  await login(page, "admin@example.test");
  await expect(page).toHaveURL("/dashboard");
  await page.route("**/api/admin/users?*", (route) =>
    route.fulfill({
      status: 503,
      json: { message: "Private database stack trace" },
    }),
  );
  await page.goto("/admin/accounts");
  await expect(
    page.getByText(
      "The service is temporarily unavailable. Please try again.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText("Private database stack trace")).toHaveCount(0);
  await page.unroute("**/api/admin/users?*");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("table")).toBeVisible();
  // Other specs add accounts, so find the administrator instead of assuming page 1.
  await page.getByLabel("Name or email").fill("admin@example.test");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("button", { name: "Demo Administrator", exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Demo Administrator", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Demo Administrator", exact: true }),
  ).toBeFocused();
});

test("traveler bookings, e-ticket, and notification center work against NestJS", async ({
  page,
}) => {
  await login(page, "checkout-traveler@example.test");
  await expect(page).toHaveURL("/dashboard");

  // Two seeded notifications, plus any ACC-15 notices the outbox sender may already have
  // delivered after the admin spec deactivated and reactivated this traveler's airline.
  const unreadPill = page.getByLabel(/^\d+ unread$/);
  await expect(unreadPill).toBeVisible();
  const unread = Number((await unreadPill.getAttribute("aria-label"))?.split(" ")[0]);
  expect(unread).toBeGreaterThanOrEqual(2);
  await page.getByRole("link", { name: "My bookings" }).first().click();
  await expect(page).toHaveURL(/\/bookings/);
  await expect(page.getByText("DEMO-FLT-02")).toBeVisible();
  await expect(page.getByText("$250.00 USD")).toBeVisible();

  await page.getByRole("link", { name: "View details" }).first().click();
  await expect(page).toHaveURL(/\/bookings\/flight\//);
  await expect(page.getByText("Divan Kamel")).toBeVisible();
  await page.getByRole("button", { name: "View e-ticket" }).click();
  await expect(page.getByRole("dialog")).toContainText("E-Ticket: DEMO-FLT-02");
  await page.getByRole("button", { name: "Close e-ticket" }).click();

  // FLT-23: the e-ticket also downloads as a PDF.
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download e-ticket (PDF)" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("e-ticket-DEMO-FLT-02.pdf");

  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1440, height: 1000 });

  await page.goto("/notifications");
  await expect(page.getByText("Flight Booking Confirmed")).toBeVisible();
  await expect(page.getByText("Account verified")).toBeVisible();
  await page.getByRole("button", { name: "Mark as read" }).first().click();
  await expect(page.getByLabel(`${unread - 1} unread`)).toBeVisible();
  await page.getByRole("button", { name: "Mark all as read" }).click();
  await expect(page.getByLabel(/unread/)).toHaveCount(0);
});

test("shared checkout handles hotel/flight policies, pending, failed, retry, success, expired, and cancellation refunds", async ({
  page,
}) => {
  await login(page, "checkout-traveler@example.test");
  await expect(page).toHaveURL("/dashboard");

  const hotelId = "607f1f77bcf86cd799439021";
  const paymentId = "607f1f77bcf86cd799439022";
  const refundId = "607f1f77bcf86cd799439023";
  let paymentStatus: "PENDING" | "FAILED" | "SUCCEEDED" = "PENDING";
  let retryCount = 0;
  let hotelStatus: "PENDING_PAYMENT" | "CONFIRMED" | "CANCELLED" =
    "PENDING_PAYMENT";

  await page.route(`**/api/hotel-bookings/${hotelId}`, (route) =>
    route.fulfill({
      status: 200,
      json: {
        id: hotelId,
        reference: hotelStatus === "PENDING_PAYMENT" ? null : "HTL-CHK-001",
        status: hotelStatus,
        hotel: { id: "607f1f77bcf86cd799439029", name: "Nile Horizon Hotel" },
        checkInDate: "2027-08-10",
        checkOutDate: "2027-08-12",
        checkInAt: "2027-08-10T14:00:00.000Z",
        checkOutAt: "2027-08-12T11:00:00.000Z",
        timeZone: "Africa/Cairo",
        nights: 2,
        rooms: [
          {
            roomId: "r1",
            name: "Deluxe Nile Suite",
            type: "SUITE",
            beds: 1,
            adults: 2,
            children: 0,
            childrenAges: [],
            pricePerNight: "160.00",
            subtotal: "320.00",
          },
        ],
        guests: { adults: 2, children: 0 },
        total: { amount: "320.00", currency: "USD" },
        policy: {
          checkInTime: "14:00",
          checkOutTime: "11:00",
          cancellationTiers: [
            { daysBefore: 7, refundPercentage: 100 },
            { daysBefore: 2, refundPercentage: 50 },
          ],
        },
        holdExpiresAt:
          hotelStatus === "PENDING_PAYMENT"
            ? new Date(Date.now() + 8 * 60_000).toISOString()
            : undefined,
        canCancel: hotelStatus === "CONFIRMED",
        paymentId: paymentStatus === "PENDING" ? undefined : paymentId,
        cancellation:
          hotelStatus === "CANCELLED"
            ? {
                daysBefore: 30,
                refundPercentage: 100,
                refundAmount: "320.00",
                refundStatus: "SUCCEEDED",
                refundId,
              }
            : undefined,
        createdAt: "2026-12-06T12:00:00.000Z",
      },
    }),
  );

  await page.route(`**/api/bookings/HOTEL/${hotelId}/policies`, (route) =>
    route.fulfill({
      status: 200,
      json: {
        bookingId: hotelId,
        bookingType: "HOTEL",
        policies: {
          checkInTime: "14:00",
          checkOutTime: "11:00",
          cancellationPolicy: {
            tiers: [
              { daysBefore: 7, refundPercentage: 100 },
              { daysBefore: 2, refundPercentage: 50 },
            ],
          },
        },
      },
    }),
  );

  await page.route(
    `**/api/bookings/HOTEL/${hotelId}/accept-policies`,
    (route) =>
      route.fulfill({
        status: 200,
        json: {
          success: true,
          bookingId: hotelId,
          bookingType: "HOTEL",
          accepted: true,
          acceptedAt: "2026-12-06T12:05:00.000Z",
        },
      }),
  );

  await page.route("**/api/payments", (route) =>
    route.fulfill({
      status: 201,
      json: {
        paymentId,
        clientSecret: "pi_test_secret_123",
        amount: 320,
        currency: "USD",
        status: "PENDING",
        policyAcceptedAt: "2026-12-06T12:05:00.000Z",
      },
    }),
  );

  await page.route(`**/api/payments/${paymentId}`, (route) =>
    route.fulfill({
      status: 200,
      json: {
        id: paymentId,
        bookingId: hotelId,
        bookingType: "HOTEL",
        amount: 320,
        currency: "USD",
        status: paymentStatus,
        transactionId: "ch_test_123",
        retryCount,
        policyAccepted: true,
        policyAcceptedAt: "2026-12-06T12:05:00.000Z",
        createdAt: "2026-12-06T12:05:01.000Z",
      },
    }),
  );

  await page.route(`**/api/payments/${paymentId}/retry`, (route) => {
    paymentStatus = "PENDING";
    retryCount += 1;
    return route.fulfill({
      status: 200,
      json: {
        paymentId,
        clientSecret: "pi_test_secret_123",
        amount: 320,
        currency: "USD",
        status: "PENDING",
        retryCount,
      },
    });
  });

  await page.route(`**/api/hotel-bookings/${hotelId}/confirm`, (route) => {
    hotelStatus = "CONFIRMED";
    return route.fulfill({
      status: 200,
      json: {
        id: hotelId,
        reference: "HTL-CHK-001",
        status: "CONFIRMED",
        hotel: { id: "607f1f77bcf86cd799439029", name: "Nile Horizon Hotel" },
        checkInDate: "2027-08-10",
        checkOutDate: "2027-08-12",
        checkInAt: "2027-08-10T14:00:00.000Z",
        checkOutAt: "2027-08-12T11:00:00.000Z",
        timeZone: "Africa/Cairo",
        nights: 2,
        rooms: [
          {
            roomId: "r1",
            name: "Deluxe Nile Suite",
            type: "SUITE",
            beds: 1,
            adults: 2,
            children: 0,
            childrenAges: [],
            pricePerNight: "160.00",
            subtotal: "320.00",
          },
        ],
        guests: { adults: 2, children: 0 },
        total: { amount: "320.00", currency: "USD" },
        policy: {
          checkInTime: "14:00",
          checkOutTime: "11:00",
          cancellationTiers: [{ daysBefore: 7, refundPercentage: 100 }],
        },
        canCancel: true,
        paymentId,
        createdAt: "2026-12-06T12:00:00.000Z",
      },
    });
  });

  await page.route(
    `**/api/hotel-bookings/${hotelId}/cancellation-quote`,
    (route) =>
      route.fulfill({
        status: 200,
        json: {
          bookingId: hotelId,
          reference: "HTL-CHK-001",
          checkInDate: "2027-08-10",
          eligible: true,
          daysBefore: 30,
          refundPercentage: 100,
          refundAmount: "320.00",
          total: "320.00",
          currency: "USD",
          cancellationTiers: [{ daysBefore: 7, refundPercentage: 100 }],
        },
      }),
  );

  await page.route(`**/api/hotel-bookings/${hotelId}/cancel`, (route) => {
    hotelStatus = "CANCELLED";
    return route.fulfill({
      status: 200,
      json: {
        id: hotelId,
        reference: "HTL-CHK-001",
        status: "CANCELLED",
        hotel: { id: "607f1f77bcf86cd799439029", name: "Nile Horizon Hotel" },
        checkInDate: "2027-08-10",
        checkOutDate: "2027-08-12",
        checkInAt: "2027-08-10T14:00:00.000Z",
        checkOutAt: "2027-08-12T11:00:00.000Z",
        timeZone: "Africa/Cairo",
        nights: 2,
        rooms: [],
        guests: { adults: 2, children: 0 },
        total: { amount: "320.00", currency: "USD" },
        policy: { checkInTime: "14:00", checkOutTime: "11:00", cancellationTiers: [] },
        canCancel: false,
        paymentId,
        cancellation: {
          daysBefore: 30,
          refundPercentage: 100,
          refundAmount: "320.00",
          refundStatus: "SUCCEEDED",
          refundId,
        },
        createdAt: "2026-12-06T12:00:00.000Z",
      },
    });
  });

  await page.route(`**/api/refunds/${refundId}`, (route) =>
    route.fulfill({
      status: 200,
      json: {
        id: refundId,
        paymentId,
        bookingId: hotelId,
        bookingType: "HOTEL",
        amount: 320,
        currency: "USD",
        stripeRefundId: "re_test_123",
        reason: "USER_CANCELLATION",
        refundPercentage: 100,
        status: "SUCCEEDED",
        createdAt: "2026-12-06T12:10:00.000Z",
      },
    }),
  );

  await page.goto(`/checkout?type=HOTEL&bookingId=${hotelId}`);
  await expect(page.getByText("Nile Horizon Hotel")).toBeVisible();
  await expect(page.getByText("$320.00 USD").first()).toBeVisible();
  await expect(page.getByText("Hold expires in")).toBeVisible();

  const proceedBtn = page.getByRole("button", {
    name: /Accept policies & continue/,
  });
  await expect(proceedBtn).toBeDisabled();
  await page.getByRole("checkbox").check();
  await expect(proceedBtn).toBeEnabled();
  await proceedBtn.click();

  await expect(page.getByText("Complete Stripe test-mode payment")).toBeVisible();

  // Simulate payment failure -> retry -> success
  paymentStatus = "FAILED";
  await page.getByRole("button", { name: "Refresh payment status" }).click();
  await expect(page.getByRole("heading", { name: "Payment failed" })).toBeVisible();
  await page.getByRole("button", { name: "Retry payment" }).click();
  await expect(page.getByText("Retries: 1")).toBeVisible();

  paymentStatus = "SUCCEEDED";
  await page.getByRole("button", { name: "Refresh payment status" }).click();
  await expect(
    page.getByRole("heading", { name: "Payment succeeded & booking confirmed" }),
  ).toBeVisible();
  await expect(page.getByText("HTL-CHK-001").first()).toBeVisible();

  // Navigate to hotel booking detail -> cancel with refund estimate -> see refund status
  await page.getByRole("link", { name: "View booking details" }).click();
  await expect(page).toHaveURL(`/bookings/hotel/${hotelId}`);
  await page.getByRole("button", { name: "Cancel reservation" }).click();
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(page.getByText("Refund succeeded").first()).toBeVisible();
  await expect(page.getByText("re_test_123")).toBeVisible();

  // Expired hold state on flight checkout
  const expiredFlightId = "607f1f77bcf86cd799439031";
  await page.route(`**/api/flight-bookings/${expiredFlightId}`, (route) =>
    route.fulfill({
      status: 200,
      json: {
        _id: expiredFlightId,
        reference: "EXP-FLT-01",
        status: "EXPIRED",
        legs: [
          {
            flightId: "f1",
            flightNumber: "DX999",
            cabinClass: "economy",
            departureAirport: "CAI",
            arrivalAirport: "CDG",
            departureTime: "2027-09-01T10:00:00.000Z",
            arrivalTime: "2027-09-01T14:00:00.000Z",
            farePerSeat: 300,
            baggageCost: 0,
            legTotal: 300,
          },
        ],
        passengers: [],
        seatCount: 1,
        currency: "USD",
        totalPrice: 300,
        firstDeparture: "2027-09-01T10:00:00.000Z",
        lastDeparture: "2027-09-01T10:00:00.000Z",
        cancellationPolicy: [],
      },
    }),
  );
  await page.route(
    `**/api/bookings/FLIGHT/${expiredFlightId}/policies`,
    (route) =>
      route.fulfill({
        status: 200,
        json: {
          bookingId: expiredFlightId,
          bookingType: "FLIGHT",
          policies: {
            cancellationPolicy: { tiers: [] },
            baggagePolicy: {
              extraBagPrice: null,
              maxExtraBagsPerPassenger: null,
              currency: "USD",
              legs: [],
            },
          },
        },
      }),
  );
  await page.goto(`/checkout?type=FLIGHT&bookingId=${expiredFlightId}`);
  await expect(
    page.getByRole("heading", { name: "Reservation hold expired" }),
  ).toBeVisible();
});
