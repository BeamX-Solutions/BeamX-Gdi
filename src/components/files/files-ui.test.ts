import { describe, expect, it } from "vitest";
import { XLSX_TYPE } from "@/files/rules";
import {
  planPick,
  sentFiles,
  uploadFailureCopy,
  uploading,
} from "./attachments";
import {
  chipFailed,
  fileStateLabel,
  formatSize,
  fileNoticeCopy,
} from "./file-copy";

const file = (name: string, size: number, type = "") =>
  new File([new Uint8Array(size)], name, { type });

let n = 0;
const makeId = () => `00000000-0000-7000-8000-${String(++n).padStart(12, "0")}`;

describe("planPick", () => {
  it("accepts allowed files with their stored type", () => {
    const plan = planPick(
      [file("sales.csv", 10), file("book.xlsx", 10)],
      0,
      0,
      makeId,
    );
    expect(plan.notice).toBeNull();
    expect(plan.accept.map((a) => a.data.contentType)).toEqual([
      "text/csv",
      XLSX_TYPE,
    ]);
  });

  it("refuses a wrong type and names the rule", () => {
    const plan = planPick([file("run.exe", 10)], 0, 0, makeId);
    expect(plan.accept).toHaveLength(0);
    expect(plan.notice).toMatch(/PDF/);
  });

  it("refuses a file over 10 MB", () => {
    const plan = planPick(
      [file("big.pdf", 10 * 1024 * 1024 + 1)],
      0,
      0,
      makeId,
    );
    expect(plan.notice).toBe("Each file can be at most 10 MB.");
  });

  it("stops at five files in the chat", () => {
    const plan = planPick([file("a.png", 5), file("b.png", 5)], 4, 0, makeId);
    expect(plan.accept).toHaveLength(1);
    expect(plan.notice).toMatch(/at most 5 files/);
  });

  it("stops at three files in one message", () => {
    const plan = planPick(
      [file("a.png", 5), file("b.png", 5), file("c.png", 5)],
      1,
      1,
      makeId,
    );
    expect(plan.accept).toHaveLength(2);
    expect(plan.notice).toMatch(/up to 3 files/);
  });
});

describe("attachment state", () => {
  const base = { name: "a.csv", contentType: "text/csv", size: 1 };
  it("sends only finished uploads and waits for running ones", () => {
    const items = [
      { ...base, fileId: "1", status: "done" as const },
      { ...base, fileId: "2", status: "error" as const },
      { ...base, fileId: "3", status: "uploading" as const },
    ];
    expect(sentFiles(items).map((f) => f.fileId)).toEqual(["1"]);
    expect(sentFiles(items)[0]).not.toHaveProperty("status");
    expect(uploading(items)).toBe(true);
    expect(uploading(items.slice(0, 2))).toBe(false);
  });

  it("maps token route statuses to the rule they broke", () => {
    expect(uploadFailureCopy(409)).toMatch(/at most 5 files/);
    expect(uploadFailureCopy(413)).toMatch(/10 MB/);
    expect(uploadFailureCopy(429)).toMatch(/this hour/);
    expect(uploadFailureCopy(null)).toMatch(/didn't upload/);
  });
});

describe("chip copy", () => {
  it("labels each state", () => {
    expect(fileStateLabel("sent")).toBe("Sent");
    expect(fileStateLabel("ready")).toBe("Read");
    expect(fileStateLabel("missing")).toBe("File removed");
    expect(fileStateLabel("failed", "password_protected")).toBe(
      "Couldn't read: password protected",
    );
    expect(fileStateLabel("failed")).toBe("Couldn't read this file");
    expect(fileStateLabel("limit")).toBe("Daily file limit reached");
  });

  it("marks only states the model never saw as failed", () => {
    expect(chipFailed("failed")).toBe(true);
    expect(chipFailed("missing")).toBe(true);
    expect(chipFailed("ready")).toBe(false);
    expect(chipFailed("sent")).toBe(false);
  });

  it("formats sizes", () => {
    expect(formatSize(10)).toBe("1 KB");
    expect(formatSize(820 * 1024)).toBe("820 KB");
    expect(formatSize(3.4 * 1024 * 1024)).toBe("3.4 MB");
  });
});

describe("fileNoticeCopy (spec 0019, AC-6, AC-7)", () => {
  it("is null when every file was read", () => {
    expect(fileNoticeCopy([])).toBeNull();
  });

  it("says why one file could not be read", () => {
    expect(
      fileNoticeCopy([
        { name: "plan.pdf", state: "failed", reason: "password_protected" },
      ]),
    ).toEqual({
      tone: "failed",
      title: "We could not read your file",
      message:
        "We could not read plan.pdf because it is password protected. Try another copy, or paste the figures here.",
    });
    expect(
      fileNoticeCopy([
        { name: "big.pdf", state: "failed", reason: "too_many_pages" },
      ])?.message,
    ).toContain("more than 50 pages");
  });

  it("says when the client can attach again past the daily cap", () => {
    const notice = fileNoticeCopy([
      { name: "a.csv", state: "limit" },
      { name: "b.csv", state: "limit" },
    ]);
    expect(notice?.tone).toBe("limit");
    expect(notice?.title).toBe("Daily file limit reached");
    expect(notice?.message).toContain("a.csv and b.csv were not read");
    expect(notice?.message).toContain("after midnight, Lagos time");
  });

  it("promises a retry when storage did not answer", () => {
    expect(fileNoticeCopy([{ name: "s.csv", state: "retry" }])).toEqual({
      tone: "limit",
      title: "Your file is not open yet",
      message:
        "We could not open s.csv just now. We will try again with your next message.",
    });
  });

  it("covers a mix in one card", () => {
    const notice = fileNoticeCopy([
      { name: "x.pdf", state: "failed", reason: "unreadable" },
      { name: "y.csv", state: "limit" },
    ]);
    expect(notice?.title).toBe("Some files could not be read");
    expect(notice?.tone).toBe("failed");
  });
});
