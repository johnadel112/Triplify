import { test, expect, type Page } from "@playwright/test";
const password = "Disposable12345";
const image = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAAAoCAIAAADBrGu+AAAA5ElEQVR42u2YwQ2DMAxFyS/HisW6ScU4VW+MwQrMwBas0ANSVdGoFH3HVsT3EdnOf5DENmmYl6ZmQ1O5CUAAAhDA+HxUDLCqD2SA1buPYoDhzglhgO2+92eA+al1ZoCten8GmKt3ZkAJ9bYMv/OgqBqeYbfOoLSO0rFpdyKz2gm3e0+qz2aA21k8lCrrnH0Iz5vkz4SH1oXzPUim/Q6H/y1OFvKNA0JqENlKfbohqoJaNbMI7MOYceLtj9hunhno1iiEz7Xk0mmYl9ipnLRLi+vZf6sIgLJ26jp9AQEIQAACOC/AC5LHeRgW+RFdAAAAAElFTkSuQmCC",
  "base64",
);
async function inspectLayout(page: Page, routeName: string) {
  const original = page.viewportSize();
  try {
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);

      const expectedImages: Record<string, number> = {
        "new-story": 0,
        "edit-draft": 1,
        search: 1,
        story: 2,
        author: 1,
        "my-posts": 0,
      };

      await expect.poll(async () => {
        return page.locator(".blog-media img").evaluateAll((elements) => {
          const images = elements as HTMLImageElement[];

          for (const image of images) {
            image.loading = "eager";
          }

          return {
            count: images.length,
            loaded: images.filter(
              (image) => image.complete && image.naturalWidth > 1
            ).length,
          };
        });
      }, { timeout: 15000 }).toEqual({
        count: expectedImages[routeName] ?? 0,
        loaded: expectedImages[routeName] ?? 0,
      });

      await page.evaluate(() => window.scrollTo(0, 0));
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: test.info().outputPath(`${routeName}-${width}.png`),
        fullPage: true,
      });
    }
  } finally {
    if (original) await page.setViewportSize(original);
  }
}
async function register(page: Page, email: string, name: string) {
  const result = await page.request.post("/api/auth/register", {
    headers: { Origin: "http://localhost:3001", "X-Triplify-CSRF": "1" },
    data: { email, name, password, consent: true },
  });
  expect(result.ok()).toBeTruthy();
}
async function login(page: Page, email: string, next = "/account/blog") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(next);
}
async function report(page: Page, reason: string, kind: "post" | "comment") {
  await page
    .getByRole("button", { name: `Report ${kind}`, exact: true })
    .click();
  await page.getByLabel("Reason").fill(reason);
  await page.getByRole("button", { name: "Submit report" }).click();
}
test("blog: draft privacy, media retry, publishing, comments, likes, reporting and moderation", async ({
  browser,
  page,
}) => {
  test.setTimeout(180000);
  const guest = await browser.newPage({ baseURL: "http://localhost:3001" });
  const reader = await browser.newPage({ baseURL: "http://localhost:3001" });
  const admin = await browser.newPage({ baseURL: "http://localhost:3001" });
  const unique = Date.now();
  const title = `Cairo story ${unique}`;
  const authorEmail = `blog-author-${unique}@example.test`;
  const readerEmail = `blog-reader-${unique}@example.test`;
  try {
    await register(page, authorEmail, "Community Author");
    await register(reader, readerEmail, "Community Reader");
    await guest.goto("/blog");
    await expect(
      guest.getByRole("heading", { name: "Stories worth sharing." }),
    ).toBeVisible();
    await guest.getByRole("link", { name: "Write a story" }).click();
    await expect(guest).toHaveURL(/login\?next=/);
    await login(page, authorEmail, "/account/blog/new");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(
      page.getByText("Enter a title of 1–150 characters."),
    ).toBeVisible();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page
      .getByLabel("Story", { exact: true })
      .fill("A private trip story. <script>not markup</script>");
    await page.getByLabel("Tags (comma separated)").fill("Egypt, Nile");

    await expect(
      page.getByText("Enter a title of 1–150 characters.", { exact: true })
    ).toHaveCount(0);

    await expect(
      page.getByText("Enter a post of 1–30,000 characters.", { exact: true })
    ).toHaveCount(0);
    await page
      .getByLabel("Select images")
      .setInputFiles({
        name: "bad.gif",
        mimeType: "image/gif",
        buffer: Buffer.from("bad"),
      });
    await expect(
      page.getByText("Only JPG and PNG images are allowed."),
    ).toBeVisible();
    await inspectLayout(page, "new-story");
    await page
      .getByLabel("Select images")
      .setInputFiles({
        name: "photo.png",
        mimeType: "image/png",
        buffer: image,
      });
    // Fail just one upload (not the create request); use the real server for the retry.
    await page.route(
      "**/api/blog/posts/*/images",
      async (route) => {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: '{"message":"Temporary failure"}',
        });
      },
      { times: 1 },
    );
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(
      page.getByRole("button", { name: "Retry images" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Retry images" }).click();
    await expect(page).toHaveURL(/\/account\/blog\/[a-f0-9]{24}\/edit/);
    const editUrl = new URL(page.url()).pathname;
    const id = editUrl.split("/")[3];
    const detail = `/blog/${id}`;
    await page.reload();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(title);
    await expect(
      page.getByText(/Saved draft images are private/),
    ).toBeVisible();
    await inspectLayout(page, "edit-draft");
    const mine = await (await page.request.get("/api/blog/posts/mine")).json();
    expect(mine.total).toBe(1);
    expect(mine.items[0].images).toHaveLength(1);
    const draftMedia = mine.items[0].images[0].url;
    const preview = "/api/blog/posts/" + id +
      "/images/" + mine.items[0].images[0].id + "/preview";

    const ownerPreview = await page.request.get(preview);
    expect(ownerPreview.status()).toBe(200);
    expect(ownerPreview.headers()["content-type"]).toContain("image/png");
    expect(ownerPreview.headers()["cache-control"]).toContain("no-store");
    expect(await ownerPreview.body()).toEqual(image);

    const previewImage = page.locator('img[src="' + preview + '"]');
    await expect(previewImage).toBeVisible();
    await expect.poll(() =>
      previewImage.evaluate((element) =>
        (element as HTMLImageElement).naturalWidth
      )
    ).toBeGreaterThan(0);

    expect((await guest.request.get(preview)).status()).toBe(401);
    // Exercise an ambiguous response after the real API successfully stores a file.
    await page
      .getByLabel("Select images")
      .setInputFiles({
        name: "second.png",
        mimeType: "image/png",
        buffer: image,
      });
    await page.route(
      "**/api/blog/posts/*/images",
      async (route) => {
        const stored = await route.fetch();
        expect(stored.ok()).toBeTruthy();
        await route.fulfill({ status: 503, body: "Upload response lost" });
      },
      { times: 1 },
    );
    await page.getByRole("button", { name: "Save draft" }).click();
    await page.getByRole("button", { name: "Retry images" }).click();
    await expect(page.getByText(/Saved images have changed/)).toBeVisible();
    const refreshed = await (
      await page.request.get("/api/blog/posts/mine")
    ).json();
    expect(refreshed.items[0].images).toHaveLength(2);
    expect((await guest.request.get(draftMedia)).status()).toBe(404);
    await guest.goto(detail);
    await expect(
      guest.getByRole("heading", { name: "That route is off the map" }),
    ).toBeVisible();
    await expect(guest.getByText(title, { exact: true })).toHaveCount(0);
    await login(reader, readerEmail, editUrl);
    expect((await reader.request.get(preview)).status()).toBe(404);
    await expect(
      reader.getByRole("heading", { name: "Post not found" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(
      page.getByText("Story published.", { exact: true }),
    ).toBeVisible();
    await guest.goto(`/blog?q=${encodeURIComponent(title)}&tag=egypt`);
    await expect(guest.getByRole("link", { name: title })).toBeVisible();
    await inspectLayout(guest, "search");
    await guest.getByRole("link", { name: title }).click();
    await expect(
      guest.getByText("A private trip story. <script>not markup</script>", {
        exact: true,
      }),
    ).toBeVisible();
    await inspectLayout(guest, "story");
    const media = await guest
      .locator(".blog-detail img")
      .first()
      .getAttribute("src");
    expect(media).toBeTruthy();
    const authorHref = await guest
      .getByRole("link", { name: "Community Author" })
      .getAttribute("href");
    expect(authorHref).toBeTruthy();
    await guest.goto(authorHref!);
    await expect(guest.getByRole("link", { name: title })).toBeVisible();
    await inspectLayout(guest, "author");
    await reader.goto(detail);
    await reader.getByLabel("Write a comment").fill("A comment to delete");
    await reader.getByRole("button", { name: "Post comment" }).click();
    await expect(
      reader.getByText("A comment to delete", { exact: true }),
    ).toBeVisible();
    await reader.getByRole("button", { name: "Delete comment" }).click();
    await reader.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(
      reader.getByText("No comments yet. Start the conversation."),
    ).toBeVisible();
    await reader.getByLabel("Write a comment").fill("A useful comment");
    await reader.getByRole("button", { name: "Post comment" }).click();
    await expect(
      reader.getByText("A useful comment", { exact: true }),
    ).toBeVisible();
    await reader.getByRole("button", { name: "Edit comment" }).click();
    await reader.getByLabel("Edit comment").fill("Updated comment");
    await reader.getByRole("button", { name: "Save comment" }).click();
    await expect(
      reader.getByText("Updated comment", { exact: true }),
    ).toBeVisible();
    await page.goto(detail);
    await expect(
      page.getByText("Updated comment", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Edit comment" }),
    ).toHaveCount(0);
    const likeButton = reader.getByRole("button", {
      name: "Like", exact: true,
    });
    const unlikeButton = reader.getByRole("button", {
      name: "Unlike", exact: true,
    });

    await expect(likeButton).toBeEnabled();
    await likeButton.click();
    await expect(unlikeButton).toBeEnabled();

    await reader.reload();
    await expect(unlikeButton).toBeEnabled();

    await unlikeButton.click();
    await expect(likeButton).toBeEnabled();

    await reader.reload();
    await expect(likeButton).toBeEnabled();
    const reason = `Comment moderation ${unique}`;
    await report(page, reason, "comment");
    await expect(page.getByText(/Report submitted/)).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await report(page, reason, "comment");
    await expect(
      page.getByText("You have already reported this item."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await login(admin, "admin@example.test", "/admin/reports");
    await admin
      .getByRole("row")
      .filter({ hasText: reason })
      .getByRole("button", { name: "hide", exact: true })
      .click();
    await admin.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(
      admin.getByText("Moderation action completed.", { exact: true }),
    ).toBeVisible();
    await guest.goto(detail);
    await expect(
      guest.getByText("No comments yet. Start the conversation."),
    ).toBeVisible();
    await expect(
      guest.getByText("Updated comment", { exact: true }),
    ).toHaveCount(0);
    const postReason = `Post moderation ${unique}`;
    await report(reader, postReason, "post");
    await expect(reader.getByText(/Report submitted/)).toBeVisible();
    await admin.reload();
    await admin
      .getByRole("row")
      .filter({ hasText: postReason })
      .getByRole("button", { name: "hide", exact: true })
      .click();
    await admin.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(
      admin.getByText("Moderation action completed.", { exact: true }),
    ).toBeVisible();
    await guest.goto(detail);
    await expect(
      guest.getByRole("heading", { name: "That route is off the map" }),
    ).toBeVisible();
    await expect(guest.getByText(title, { exact: true })).toHaveCount(0);
    await guest.goto(`/blog?q=${encodeURIComponent(title)}`);
    await expect(
      guest.locator("#main").getByText("No published posts match your search."),
    ).toBeVisible();
    await guest.goto(authorHref!);
    await expect(guest.getByRole("link", { name: title })).toHaveCount(0);
    expect((await guest.request.get(media!)).status()).toBe(404);
    await page.goto("/account/blog");
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await inspectLayout(page, "my-posts");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(
      page.getByText("Post deleted.", { exact: true }),
    ).toBeVisible();
  } finally {
    await guest.close();
    await reader.close();
    await admin.close();
  }
});
