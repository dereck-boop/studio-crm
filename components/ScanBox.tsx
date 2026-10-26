"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
declare global { interface Window { BarcodeDetector?: new (o?: { formats: string[] }) => Detector } }

/**
 * Scan a gear label: a USB/Bluetooth scanner types the code into the box (and presses Enter),
 * or the phone camera reads it where the browser supports it (Chrome on Android, desktop Chrome).
 * On an iPhone, pointing the Camera app at the label opens this page directly.
 */
export function ScanBox() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState(false);
  const [supported, setSupported] = useState(false);
  const go = (code: string) => code.trim() && router.push(`/equipment/scan?code=${encodeURIComponent(code.trim())}`);

  // Whether the browser can read barcodes is only known in the browser, after the first render.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setSupported(typeof window !== "undefined" && !!window.BarcodeDetector); input.current?.focus(); }, []);
  useEffect(() => {
    if (!camera || !window.BarcodeDetector) return;
    let stream: MediaStream | null = null;
    let stop = false;
    const detector = new window.BarcodeDetector({ formats: ["qr_code", "code_128", "code_39", "ean_13", "upc_a"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        while (!stop) {
          const found = await detector.detect(video.current).catch(() => []);
          if (found[0]) { stop = true; go(found[0].rawValue); break; }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setCamera(false);
      }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  return (
    <div className="space-y-3">
      <form onSubmit={(e) => { e.preventDefault(); go(input.current?.value ?? ""); if (input.current) input.current.value = ""; }} className="flex gap-2">
        <input ref={input} name="code" autoComplete="off" placeholder="Scan or type a label code, serial or asset tag" className="input flex-1 font-mono" />
        <button className="btn-primary">Find</button>
      </form>
      {supported && (
        <button type="button" onClick={() => setCamera(!camera)} className="btn-secondary btn-sm">{camera ? "Stop camera" : "Use the camera"}</button>
      )}
      {camera && <video ref={video} muted playsInline className="w-full max-w-sm rounded-md bg-black" />}
      {!supported && <p className="text-xs text-gray-500">On a phone, just point the camera app at a label: it opens the item here.</p>}
    </div>
  );
}
