"use client";
import { useEffect, useState } from "react";

/**
 * The studio logo with its flat background removed: pixels matching the corner colour become
 * transparent, then the image is cropped to what's left.
 * Logos that are already transparent (or have no flat background) are shown as they are.
 */
export function StudioLogo({ src, className }: { src: string; className?: string }) {
  const [clean, setClean] = useState<string | null>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      try {
        setClean(removeBackground(img));
      } catch {
        setClean(src);
      }
    };
    img.onerror = () => setClean(src);
    img.src = src;
  }, [src]);

  // Hold the space until processed so the original background never flashes.
  if (!clean) return <span className={`block aspect-[4/1] ${className ?? ""}`} />;
  return <img src={clean} alt="" className={className} />;
}

const TOLERANCE = 40; // colour distance still counted as "background"

function removeBackground(img: HTMLImageElement): string {
  const w = img.naturalWidth, h = img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;

  // Background colour = the corners, if they agree and are opaque.
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((i) => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2], px[i * 4 + 3]]);
  if (corners.some((c) => c[3] < 250)) return img.src; // already transparent
  const [r, g, b] = corners[0];
  const dist = (i: number) => Math.max(Math.abs(px[i] - r), Math.abs(px[i + 1] - g), Math.abs(px[i + 2] - b));
  if (corners.some((c) => Math.max(Math.abs(c[0] - r), Math.abs(c[1] - g), Math.abs(c[2] - b)) > TOLERANCE)) return img.src;

  // Clear every background-coloured pixel, including holes inside letters and shapes.
  // Near-background pixels fade out so anti-aliased edges stay smooth.
  for (let i = 0; i < px.length; i += 4) {
    const d = dist(i);
    if (d <= TOLERANCE / 2) px[i + 3] = 0;
    else if (d <= TOLERANCE) px[i + 3] = Math.round(px[i + 3] * ((d - TOLERANCE / 2) / (TOLERANCE / 2)));
  }
  ctx.putImageData(data, 0, 0);

  // Crop to the visible logo.
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (px[(y * w + x) * 4 + 3] > 10) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return img.src; // nothing left: the "background" was the logo
  const out = document.createElement("canvas");
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext("2d")!.drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}
