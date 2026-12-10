import { describe, expect, it } from "vitest";
import { avatarInitial, displayName } from "./roster-name";

describe("displayName", () => {
  it("removes only a known shift code appended to the end", () => {
    expect(displayName("Nguyễn Đăng Tiến 0830_9")).toBe("Nguyễn Đăng Tiến");
    expect(displayName("Nguyễn Trọng 2200_9")).toBe("Nguyễn Trọng");
    expect(displayName("Võ Văn Phải 0600_9")).toBe("Võ Văn Phải");
    expect(displayName("Ngô Văn Sang 1400_9")).toBe("Ngô Văn Sang");
  });

  it("preserves ordinary names and legitimate trailing numbers", () => {
    expect(displayName("Trần Trung Phước")).toBe("Trần Trung Phước");
    expect(displayName("Nguyễn Văn A 6")).toBe("Nguyễn Văn A 6");
    expect(displayName("Nguyễn Văn B 12")).toBe("Nguyễn Văn B 12");
    expect(displayName("Nguyễn Văn C 0830_9 phụ trách")).toBe("Nguyễn Văn C 0830_9 phụ trách");
  });
});

describe("avatarInitial", () => {
  it("uses the first letter of the final name word", () => {
    expect(avatarInitial("Trần Trung Phước")).toBe("P");
    expect(avatarInitial("Nguyễn Đăng Tiến 0830_9")).toBe("T");
    expect(avatarInitial("Võ Văn Phải")).toBe("P");
  });

  it("falls back to the only name word and handles blank names", () => {
    expect(avatarInitial("Nguyễn")).toBe("N");
    expect(avatarInitial("   ")).toBe("");
  });
});
