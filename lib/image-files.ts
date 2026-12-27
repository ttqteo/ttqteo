/**
 * Ảnh nên tải lên từ một lần dán hay thả, hoặc mảng rỗng để ô soạn dán như
 * thường. Trang soạn bài thường và ô mã của bài HTML dùng chung luật này.
 *
 * Word, Excel và PowerPoint copy kèm một ảnh chụp vùng chọn bên cạnh HTML.
 * HTML có chữ thì người dùng đang dán chữ, ảnh kia chỉ là bản xem trước. Còn
 * "Copy image" trên trình duyệt thì HTML chỉ có một thẻ `<img>` trỏ về trang
 * gốc: tải file lên thì ảnh là của mình, không phụ thuộc trang kia còn giữ.
 */
export function imageFilesFrom(
  data: Pick<DataTransfer, "files" | "getData"> | null,
): File[] {
  if (!data) return [];
  const images = Array.from(data.files).filter((file) =>
    file.type.startsWith("image/"),
  );
  if (images.length === 0) return [];
  const html = data.getData("text/html");
  if (
    html &&
    new DOMParser().parseFromString(html, "text/html").body.textContent?.trim()
  ) {
    return [];
  }
  return images;
}
