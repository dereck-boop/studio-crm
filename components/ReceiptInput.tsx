"use client";

/**
 * Receipt picker that shrinks phone photos (often 3–5 MB) to a sharp ~1600px JPEG before upload,
 * so they stay small enough to store. PDFs and small images go up as they are.
 */
export function ReceiptInput({ name = "receipt" }: { name?: string }) {
  async function shrink(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file || !file.type.startsWith("image/") || file.size < 900_000) return;
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
      if (!blob) return;
      const dt = new DataTransfer();
      dt.items.add(new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
      input.files = dt.files;
    } catch {
      // Leave the original; the server rejects it if it's too big.
    }
  }
  return <input type="file" name={name} accept="image/*,application/pdf" onChange={shrink} className="block w-full text-sm" />;
}
