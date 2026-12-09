export const metadata = { title: "Privacy notice (POPIA) | E-Trolley" };

export default function Privacy() {
  return (
    <main className="page">
      <div className="card">
        <h1>Privacy notice (POPIA)</h1>
        <p className="muted">Pilot version. Last updated 9 December 2026.</p>
        <p>E-Trolley connects customers, local stores and delivery drivers around Thohoyandou. This notice explains what personal information we collect and why, as required by the Protection of Personal Information Act (POPIA).</p>
        <h3>What we collect</h3>
        <ul>
          <li><b>Customers:</b> name, email, mobile number, delivery addresses, orders and payment status. We never see or store your card details. Payments are handled by PayFast.</li>
          <li><b>Stores:</b> trading name, address, owner details, business and identity documents you upload, products and order history.</li>
          <li><b>Drivers:</b> name, phone, vehicle details, identity and licence documents you upload, job history and delivery photos.</li>
        </ul>
        <h3>Why we use it</h3>
        <p>To create your account, take and deliver orders, take payment and pay refunds, pay stores and drivers, keep the platform safe, and meet legal duties. We do not sell your information or use it for third-party marketing.</p>
        <h3>Who sees what</h3>
        <ul>
          <li>A store sees the items it must pack, your first name and your delivery suburb. It does not see your phone number or full address.</li>
          <li>A driver sees the pickup and drop-off address for a job they accepted. Your phone number is shown only after the driver collects your order.</li>
          <li>Delivery photos and uploaded documents are kept in private storage. Only our review team (and the customer, for their own delivery photo) can open them.</li>
          <li>Service providers we rely on: PayFast (payments), Supabase (database and storage), Vercel (hosting), and OpenStreetMap services (address search and distance).</li>
        </ul>
        <h3>How long we keep it</h3>
        <p>Order and payment records are kept for 5 years for tax and dispute purposes. Driver identity documents are kept while the driver is active and for 12 months after. You can ask us to delete your account and other information we are not required to keep.</p>
        <h3>Your rights</h3>
        <p>You may ask to see, correct or delete your information, or object to how we use it. You may also complain to the Information Regulator (inforeg.org.za).</p>
        <h3>Contact</h3>
        <p>Information Officer, E-Trolley. Email: <a href="mailto:mabilaetrolley@gmail.com">mabilaetrolley@gmail.com</a>.</p>
      </div>
    </main>
  );
}
