export const metadata = { title: "Returns and refunds | E-Trolley" };

export default function Returns() {
  return (
    <main className="page">
      <div className="card">
        <h1>Returns and refunds</h1>
        <p className="muted">Pilot version. Last updated 9 December 2026.</p>
        <h3>When you get a refund</h3>
        <ul>
          <li>A store rejects or cannot supply your items: we refund the goods and the delivery fee for that store&apos;s part.</li>
          <li>We could not complete a delivery: we refund that part once the parcel is back with the store.</li>
          <li>You cancel before paying: nothing is charged.</li>
        </ul>
        <h3>Wrong, damaged or missing items</h3>
        <p>Tell us within 24 hours of delivery at <a href="mailto:mabilaetrolley@gmail.com">mabilaetrolley@gmail.com</a> with your order number and a photo. If the problem is confirmed, we refund the affected items or arrange a replacement. Fresh food cannot be returned, but it is covered if it arrives spoiled or wrong.</p>
        <h3>Changed your mind</h3>
        <p>Because these are groceries and local goods delivered the same day, we cannot take back perishable or opened items. For other unopened goods, contact the store through us within 24 hours.</p>
        <h3>How refunds are paid</h3>
        <p>Refunds go back to the payment method you used through PayFast. After we pay it you get a notification in the app. It can take a few working days to show in your account.</p>
        <p>This does not limit your rights under the Consumer Protection Act. See our <a href="/terms">terms of use</a>.</p>
      </div>
    </main>
  );
}
