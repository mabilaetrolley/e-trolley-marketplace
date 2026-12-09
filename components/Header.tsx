import { createClient, getUser, hasRole } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";

export default async function Header() {
  let user = null;
  let isAdmin = false;
  let isDispatch = false;
  let cartCount = 0;
  let unread = 0;
  try {
    user = await getUser();
    if (user) {
      isAdmin = await hasRole(user.id, "admin");
      isDispatch = isAdmin || (await hasRole(user.id, "logistics"));
      const supabase = await createClient();
      const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null);
      unread = count ?? 0;
      const { data: cart } = await supabase.from("carts").select("id").eq("customer_id", user.id).maybeSingle();
      if (cart) {
        const { data: rows } = await supabase.from("cart_items").select("quantity").eq("cart_id", cart.id);
        cartCount = (rows ?? []).reduce((n, r) => n + r.quantity, 0);
      }
    }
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
              <a className="ghost" href="/orders">
                Orders{unread > 0 ? ` (${unread})` : ""}
              </a>
              <a className="ghost" href="/account">
                Account
              </a>
              <a className="ghost" href="/sell">
                Sell
              </a>
              <a className="ghost" href="/driver">
                Drive
              </a>
              {isDispatch && (
                <a className="ghost" href="/logistics">
                  Dispatch
                </a>
              )}
              {isAdmin && (
                <a className="ghost" href="/admin">
                  Admin
                </a>
              )}
              <a className="primary" href="/cart">
                Trolley ({cartCount})
              </a>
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
