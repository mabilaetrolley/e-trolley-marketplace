import { uploadDoc } from "@/app/docs/actions";
import { DOC_LABEL } from "@/lib/docs";

type Doc = { kind: string; name: string };

export default function DocUpload({ subject, storeId, kinds, uploaded }: { subject: "driver" | "store"; storeId?: string; kinds: { key: string; label: string }[]; uploaded: Doc[] }) {
  return (
    <div style={{ marginTop: 14 }}>
      <h3 style={{ marginBottom: 6 }}>Documents</h3>
      <p className="muted">Upload clear photos or scans (PDF, JPG or PNG, up to 3.5 MB each). Only our review team can see them.</p>
      {uploaded.length > 0 && (
        <ul className="muted" style={{ margin: "6px 0 10px 18px" }}>
          {uploaded.map((d) => (
            <li key={d.name}>{DOC_LABEL[d.kind] ?? d.kind} · uploaded</li>
          ))}
        </ul>
      )}
      <form action={uploadDoc} className="row">
        <input type="hidden" name="subject" value={subject} />
        {storeId && <input type="hidden" name="store_id" value={storeId} />}
        <select name="kind" required defaultValue="" aria-label="Document type" style={{ padding: 7, border: "1px solid var(--line)", borderRadius: 8 }}>
          <option value="" disabled>Document type…</option>
          {kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
        </select>
        <input type="file" name="file" accept="application/pdf,image/jpeg,image/png" required />
        <button className="btn-sm" type="submit">Upload</button>
      </form>
    </div>
  );
}
