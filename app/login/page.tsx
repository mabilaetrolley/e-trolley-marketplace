import Notice from "@/components/Notice";
import { requestPasswordReset, signIn } from "@/app/actions/auth";

export const dynamic = "force-dynamic";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string }>;
}) {
  const sp = await searchParams;
  return (
    <main className="page narrow">
      <div className="card">
        <h2>Sign in to E-Trolley</h2>
        <Notice error={sp.error} message={sp.message} />
        <form action={signIn} className="stack">
          <input type="hidden" name="next" value={sp.next ?? "/"} />
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required autoComplete="email" />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" required autoComplete="current-password" />
          </div>
          <button className="primary" type="submit">Sign in</button>
        </form>
        <p className="muted">
          New here? <a href="/signup"><b>Create an account</b></a>
        </p>
      </div>
      <div className="card">
        <h3>Forgot your password?</h3>
        <form action={requestPasswordReset} className="stack">
          <div className="field">
            <label htmlFor="remail">Email</label>
            <input id="remail" name="email" type="email" required />
          </div>
          <button className="ghost" type="submit">Email me a reset link</button>
        </form>
      </div>
    </main>
  );
}
