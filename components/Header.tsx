import { getUser, hasRole } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";

export default async function Header() {
  let user = null;
  let isAdmin = false;
  try {
    user = await getUser();
    if (user) isAdmin = await hasRole(user.id, "admin");
  } catch {
    // Environment not configured yet: render the signed-out header.
  }
  return (
    <>
      <div className="top">
        <span>Delivering opportunity to local communities</span>
        <span>Support: 0800 E-TROLLEY · English / Tshivenda</span>
      </div>
      <nav className="nav">
        <a href="/" className="logo">
          E-<i>Trolley</i>
        </a>
        <form action="/" method="get" className="search">
          <input name="q" placeholder="Search groceries, stores, clothing or baskets..." aria-label="Search products" />
          <button type="submit">Search</button>
        </form>
        <div className="nav-actions">
          {user ? (
            <>
              <a className="ghost" href="/account">
                Account
              </a>
              <a className="ghost" href="/sell">
                Sell
              </a>
              {isAdmin && (
                <a className="ghost" href="/admin">
                  Admin
                </a>
              )}
              <form action={signOut}>
                <button className="ghost" type="submit">
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <>
              <a className="ghost" href="/login">
                Login
              </a>
              <a className="ghost" href="/sell">
                Sell
              </a>
              <a className="primary" href="/signup">
                Sign up
              </a>
            </>
          )}
        </div>
      </nav>
    </>
  );
}
