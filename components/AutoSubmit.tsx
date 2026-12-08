"use client";
import { useEffect, useRef } from "react";

export default function AutoSubmit({ action, fields }: { action: string; fields: [string, string][] }) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const t = setTimeout(() => ref.current?.submit(), 600);
    return () => clearTimeout(t);
  }, []);
  return (
    <form ref={ref} action={action} method="post">
      {fields.map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <noscript>
        <p>JavaScript is off. Press the button to continue to PayFast.</p>
      </noscript>
      <button className="primary" type="submit">Continue to PayFast</button>
    </form>
  );
}
