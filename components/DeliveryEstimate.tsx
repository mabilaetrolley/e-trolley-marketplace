"use client";
import { useState } from "react";

// Indicative only. The final fee is always calculated on the server from road distance.
export default function DeliveryEstimate() {
  const [km, setKm] = useState(5);
  const distance = Math.max(0, km - 1) * 3;
  return (
    <div className="hero-card">
      <h3>Delivery estimate</h3>
      <div className="field">
        <label htmlFor="km">Your distance from store (km)</label>
        <input id="km" type="number" value={km} min={0} max={50} onChange={(e) => setKm(Number(e.target.value) || 0)} />
      </div>
      <div className="fee">
        <span>Base delivery</span>
        <b>R25</b>
      </div>
      <div className="fee">
        <span>Distance charge</span>
        <b>R{distance}</b>
      </div>
      <div className="fee">
        <span>Estimated total</span>
        <b>R{25 + distance}</b>
      </div>
      <small>Pilot model: R25 base + R3/km after the first kilometre. The final fee is confirmed before payment.</small>
    </div>
  );
}
