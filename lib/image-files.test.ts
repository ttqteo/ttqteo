import { describe, expect, it } from "vitest";
import { imageFilesFrom } from "./image-files";

const png = () => new File(["x"], "a.png", { type: "image/png" });

describe("imageFilesFrom", () => {
  const clipboard = (files: File[], html = "") => ({
    files: files as unknown as FileList,
    getData: (type: string) => (type === "text/html" ? html : ""),
  });

  it("ảnh chụp màn hình: chỉ có file", () => {
    const file = png();
    expect(imageFilesFrom(clipboard([file]))).toEqual([file]);
  });

  it("Copy image trên trình duyệt: HTML chỉ có một thẻ img", () => {
    const file = png();
    const html = '<meta charset="utf-8"><img src="https://a.dev/x.png">';
    expect(imageFilesFrom(clipboard([file], html))).toEqual([file]);
  });

  it("copy từ Excel hay Word: HTML có chữ, ảnh kèm theo chỉ là bản xem trước", () => {
    const html = "<table><tr><td>Fail-open</td></tr></table>";
    expect(imageFilesFrom(clipboard([png()], html))).toEqual([]);
  });

  it("chỉ lấy file ảnh", () => {
    const file = png();
    const pdf = new File(["x"], "a.pdf", { type: "application/pdf" });
    expect(imageFilesFrom(clipboard([pdf, file]))).toEqual([file]);
  });

  it("không có clipboard", () => {
    expect(imageFilesFrom(null)).toEqual([]);
  });
});
