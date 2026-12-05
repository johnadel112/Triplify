import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  blog,
  chronologicalComments,
  findOwnedPost,
  normalizePost,
  validateImages,
  validatePost,
  MAX_IMAGE_BYTES,
} from "./blog";
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => vi.unstubAllGlobals());
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
it("normalizes tags and rejects duplicate, empty and excessive fields", () => {
  const input = {
    title: " Nile ",
    body: " Story ",
    status: "DRAFT" as const,
    tags: [" Egypt ", "egypt"],
  };
  expect(normalizePost(input)).toMatchObject({
    title: "Nile",
    body: "Story",
    tags: ["egypt", "egypt"],
  });
  expect(validatePost(input).tags).toMatch(/duplicate/i);
  expect(
    validatePost({
      ...input,
      title: " ",
      body: "x".repeat(30001),
      tags: ["one", "two", "three", "four", "five", "six"],
    }),
  ).toMatchObject({
    title: expect.any(String),
    body: expect.any(String),
    tags: expect.any(String),
  });
});
it("validates selected images and existing image count", () => {
  const png = new File([new Uint8Array(8)], "image.png", { type: "image/png" });
  expect(validateImages([png], 4)).toBeNull();
  expect(validateImages([png], 5)).toMatch(/five/);
  expect(
    validateImages([new File(["x"], "bad.gif", { type: "image/gif" })], 0),
  ).toMatch(/JPG/);
  expect(
    validateImages(
      [
        new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], "large.png", {
          type: "image/png",
        }),
      ],
      0,
    ),
  ).toMatch(/5 MB/);
});
it("encodes public filters and fetches only the private owned listing for drafts", async () => {
  fetchMock.mockResolvedValueOnce(
    response({ items: [], page: 1, pageCount: 0, total: 0 }),
  );
  await blog.list({ q: "New Cairo & Giza", tag: "a/b", page: 2 });
  expect(fetchMock.mock.calls[0][0]).toBe(
    "/api/blog/posts?q=New+Cairo+%26+Giza&tag=a%2Fb&page=2",
  );
  fetchMock
    .mockResolvedValueOnce(
      response({ items: [{ id: "other" }], page: 1, pageCount: 2, total: 11 }),
    )
    .mockResolvedValueOnce(
      response({
        items: [{ id: "owned", status: "DRAFT" }],
        page: 2,
        pageCount: 2,
        total: 11,
      }),
    );
  await expect(findOwnedPost("owned")).resolves.toMatchObject({
    id: "owned",
    status: "DRAFT",
  });
  expect(fetchMock.mock.calls.slice(1).map((c) => c[0])).toEqual([
    "/api/blog/posts/mine?page=1",
    "/api/blog/posts/mine?page=2",
  ]);
});
it("sends confirmation for deletion and multipart images with CSRF", async () => {
  fetchMock.mockImplementation(() => response({ deleted: true }));
  await blog.remove("post");
  expect(fetchMock.mock.calls[0][1].body).toBe('{"confirmation":true}');
  await blog.upload("post", [
    new File(["image"], "a.png", { type: "image/png" }),
  ]);
  const init = fetchMock.mock.calls[1][1];
  expect(init.headers.get("X-Triplify-CSRF")).toBe("1");
  expect(init.headers.has("Content-Type")).toBe(false);
  expect(init.body.getAll("images")).toHaveLength(1);
});
it("returns server like state and preserves duplicate report conflict", async () => {
  fetchMock
    .mockResolvedValueOnce(response({ liked: false, message: "Like removed" }))
    .mockResolvedValueOnce(
      response({ code: "ALREADY_REPORTED", message: "Already reported" }, 409),
    );
  await expect(blog.toggleLike("post")).resolves.toMatchObject({
    liked: false,
  });
  await expect(blog.report("COMMENT", "id", "reason")).rejects.toMatchObject({
    status: 409,
    code: "ALREADY_REPORTED",
  });
});

it("shows oldest-first comment pages of ten, including a partial final page", async () => {
  const newestFirst = Array.from({ length: 23 }, (_, index) => ({
    id: String(23 - index),
  }));
  fetchMock.mockImplementation((url: string) => {
    const page = Number(
      new URL(url, "http://localhost").searchParams.get("page"),
    );
    return response({
      items: newestFirst.slice((page - 1) * 10, page * 10),
      page,
      pageCount: 3,
      total: 23,
    });
  });
  const pages = await Promise.all(
    [1, 2, "latest" as const].map((page) =>
      chronologicalComments("post", page),
    ),
  );
  expect(pages.map((page) => page.items.length)).toEqual([10, 10, 3]);
  expect(
    pages.flatMap((page) => page.items.map((comment) => comment.id)),
  ).toEqual(Array.from({ length: 23 }, (_, index) => String(index + 1)));
});
