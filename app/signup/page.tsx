import Notice from "@/components/Notice";
import { signUp } from "@/app/actions/auth";
import { LANGUAGES } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function Signup({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="page narrow">
      <div className="card">
        <h2>Create your account</h2>
        <Notice error={sp.error} />
        <form action={signUp} className="stack">
          <div className="field">
            <label htmlFor="full_name">Full name</label>
            <input id="full_name" name="full_name" required autoComplete="name" />
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required autoComplete="email" />
          </div>
          <div className="field">
            <label htmlFor="phone">Mobile number (optional)</label>
            <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="082 123 4567" />
          </div>
          <div className="field">
            <label htmlFor="password">Password (min. 8 characters)</label>
            <input id="password" name="password" type="password" minLength={8} required autoComplete="new-password" />
          </div>
          <div className="field">
            <label htmlFor="language">Preferred language</label>
            <select id="language" name="language" defaultValue="en">
              {LANGUAGES.map((l) => (
                <option key={l.key} value={l.key}>{l.label}</option>
              ))}
            </select>
          </div>
          <button className="primary" type="submit">Create account</button>
        </form>
        <p className="muted">
          By signing up you agree to our <a href="/terms"><b>terms of use</b></a> and <a href="/privacy"><b>privacy notice (POPIA)</b></a>. Already registered? <a href="/login"><b>Sign in</b></a>
        </p>
      </div>
    </main>
  );
}
