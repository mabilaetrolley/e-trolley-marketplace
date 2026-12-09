import type { Metadata, Viewport } from "next";
import "./prototype.css";
import "./extra.css";
import Header from "@/components/Header";

export const metadata: Metadata = {
  title: "E-Trolley Local Marketplace",
  description: "Your community's trolley, delivered. Local stores, local drivers, one platform.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Header />
        {children}
        <footer className="footer">
          <div>
            <div className="logo" style={{ color: "white" }}>
              E-<i>Trolley</i>
            </div>
            <p>An inclusive local-commerce and logistics marketplace connecting communities, retailers and delivery partners.</p>
          </div>
          <div>
            <b>Marketplace</b>
            <p>
              <a href="/">Shop</a>
              <br />
              <a href="/sell">Become a seller</a>
            </p>
          </div>
          <div>
            <b>Trust</b>
            <p>
              <a href="/privacy">Privacy / POPIA</a>
              <br />
              <a href="/terms">Terms of use</a>
              <br />
              <a href="/returns">Returns and refunds</a>
              <br />
              <a href="/help">Help centre</a>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
