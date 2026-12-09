"use client";

import { useState } from "react";

// Takes a delivery photo and shrinks it in the browser so phone photos fit the upload limit.
export default function ProofPhoto() {
  const [note, setNote] = useState("");

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.8));
      if (!blob) throw new Error("no blob");
      const out = new File([blob], "proof.jpg", { type: "image/jpeg" });
      const dt = new DataTransfer();
      dt.items.add(out);
      input.files = dt.files;
      setNote(`Photo ready (${Math.round(out.size / 1024)} KB)`);
    } catch {
      setNote(file.size > 4_000_000 ? "That photo is too large. Take it again at a lower quality." : "Photo ready");
    }
  }

  return (
    <label className="stack" style={{ gap: 4 }}>
      <span><b>Delivery photo</b> (the parcel at the door, or the customer receiving it)</span>
      <input type="file" name="photo" accept="image/*" capture="environment" required onChange={onChange} />
      {note && <span className="muted">{note}</span>}
    </label>
  );
}
