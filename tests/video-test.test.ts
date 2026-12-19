import { describe, expect, test } from "vitest";
import { clipFile, recordingType, canShareFile } from "@/app/video-test/clip";

describe("preview video", () => {
  test("prefers H.264 over a generic MP4 and refuses WebM-only browsers", () => {
    expect(recordingType(t => t === "video/mp4" || t.includes("avc1"))).toContain("avc1");
    expect(recordingType(t => t === "video/mp4")).toBe("video/mp4");
    expect(recordingType(t => t === "video/webm")).toBeUndefined();
  });

  test("only offers a nonempty MP4 below 16 MB with an AVC decoder configuration", async () => {
    const header = "\0\0\0 ftypisom";
    const blob = new Blob([header, "avc1", "avcC"]);
    const file = await clipFile(blob);
    expect(file.type).toBe("video/mp4");
    expect(file.name).toBe("omerta-test.mp4");
    expect(file.size).toBe(blob.size);
    await expect(clipFile(new Blob())).rejects.toThrow(/empty/);
    await expect(clipFile(new Blob([new Uint8Array(16_000_000)]))).rejects.toThrow(/16 MB/);
    await expect(clipFile(new Blob([header, "vp09"]))).rejects.toThrow(/H.264/);
    await expect(clipFile(new Blob(["webm avcC"]))).rejects.toThrow(/H.264/);
  });

  test("checks file sharing with the actual file, including browsers that reject the check", () => {
    const file = new File(["demo"], "omerta-test.mp4", { type: "video/mp4" });
    const share = async () => {};
    expect(canShareFile({}, file)).toBe(false);
    expect(canShareFile({ share, canShare: () => false }, file)).toBe(false);
    expect(canShareFile({ share, canShare: () => { throw new Error(); } }, file)).toBe(false);
    expect(canShareFile({ share, canShare: data => data?.files?.[0] === file }, file)).toBe(true);
  });
});
