import { describe, expect, it } from "vitest";
import { tokenFromFragment } from "./email-auth";
import { emailOnlySchema, resetPasswordSchema } from "./validation";

const token = "A".repeat(40) + "b-_";

describe("tokenFromFragment (ACC-02, ACC-07)", () => {
  it("reads the emailed token from the URL fragment", () => {
    expect(tokenFromFragment(`#token=${token}`)).toBe(token);
    expect(tokenFromFragment(`token=${token}`)).toBe(token);
    expect(tokenFromFragment(`#foo=1&token=${token}`)).toBe(token);
  });

  it("rejects missing, short, long or non-base64url tokens", () => {
    expect(tokenFromFragment("")).toBeNull();
    expect(tokenFromFragment("#")).toBeNull();
    expect(tokenFromFragment("#token=")).toBeNull();
    expect(tokenFromFragment(`#token=${token.slice(1)}`)).toBeNull();
    expect(tokenFromFragment(`#token=${token}A`)).toBeNull();
    expect(tokenFromFragment(`#token=${token.slice(1)}+`)).toBeNull();
    expect(tokenFromFragment(`#token=${token.slice(1)}%3C`)).toBeNull();
  });
});

describe("recovery form validation", () => {
  it("requires a valid email", () => {
    expect(emailOnlySchema.safeParse({ email: " traveler@example.test " }).success).toBe(true);
    expect(emailOnlySchema.safeParse({ email: "nope" }).success).toBe(false);
  });

  it("applies the password policy and matching confirmation", () => {
    expect(resetPasswordSchema.safeParse({ newPassword: "Lagos2027x", confirmPassword: "Lagos2027x" }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ newPassword: "short1", confirmPassword: "short1" }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ newPassword: "lettersonly", confirmPassword: "lettersonly" }).success).toBe(false);
    const mismatch = resetPasswordSchema.safeParse({ newPassword: "Lagos2027x", confirmPassword: "Lagos2027y" });
    expect(mismatch.success).toBe(false);
    expect(mismatch.error?.issues[0].path).toEqual(["confirmPassword"]);
  });
});
