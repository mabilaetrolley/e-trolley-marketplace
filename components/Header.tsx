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
    // Render the public header while environment configuration is incomplete.
  }
  return (
    <>
      <div className="top">
        <span>Local stores · Local drivers · Delivered to your door</span>
        <span>Thohoyandou and surrounding communities</span>
      </div>
      <nav className="nav" aria-label="Main navigation">
        <a href="/" className="logo" aria-label="E-Trolley home">E-<i>Trolley</i></a>
        <form action="/" method="get" className="search" role="search">
          <input name="q" placeholder="Search products, stores or categories..." aria-label="Search products" />
          <button type="submit">Search</button>
        </form>
        <div className="nav-actions">
          {user ? (
            <>
              <a className="ghost" href="/orders">Orders{unread > 0 ? ` (${unread})` : ""}</a>
              <a className="ghost" href="/account">Profile</a>
              {isDispatch && <a className="ghost" href="/logistics">Dispatch</a>}
              {isAdmin && <a className="ghost" href="/admin">Admin</a>}
              <a className="primary" href="/cart">Trolley ({cartCount})</a>
              <form action={signOut}><button className="ghost" type="submit">Sign out</button></form>
            </>
          ) : (
            <>
              <a className="ghost" href="/login">Log in</a>
              <a className="primary" href="/signup">Register</a>
            </>
          )}
        </div>
      </nav>
    </>
  );
}
