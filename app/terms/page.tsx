export const metadata = { title: "Terms of use | E-Trolley" };

export default function Terms() {
  return (
    <main className="page">
      <div className="card">
        <h1>Terms of use</h1>
        <p className="muted">Pilot version. Last updated 9 December 2026.</p>
        <h3>About E-Trolley</h3>
        <p>E-Trolley is a marketplace. Independent local stores sell the products, independent drivers deliver them, and E-Trolley provides the platform, takes payment on the store&apos;s behalf and handles refunds and payouts.</p>
        <h3>Customers</h3>
        <ul>
          <li>Prices include VAT where applicable. Delivery is charged per store, at R25 plus R3 per km after the first kilometre up to 5 km, R4 per km from 5 km to 10 km. We do not deliver beyond 10 km.</li>
          <li>An order is confirmed once PayFast confirms your payment. Unpaid orders are released after 30 minutes.</li>
          <li>If a store cannot supply part of your order, or a delivery fails, you are refunded for that part (goods and delivery) to your original payment method.</li>
          <li>Please give an accurate address and be reachable by phone during delivery.</li>
        </ul>
        <h3>Stores</h3>
        <ul>
          <li>Every store is reviewed before it goes live. We may suspend a store for false listings, unsafe goods, repeated rejected orders or customer complaints.</li>
          <li>You are responsible for the accuracy, legality and safety of what you sell, including age-restricted and food items.</li>
          <li>We pay you the goods total of each delivered order, less any platform commission shown to you, after delivery.</li>
        </ul>
        <h3>Drivers</h3>
        <ul>
          <li>Drivers are independent. You must be approved, hold a valid licence for your vehicle where required, and drive safely and lawfully.</li>
          <li>You earn the delivery fee for each job you complete. A photo is required as proof of delivery.</li>
          <li>Do not open or tamper with orders. If you cannot deliver, report it in the app straight away.</li>
        </ul>
        <h3>General</h3>
        <p>We may suspend accounts that break these terms. Our liability is limited to the value of the order to the extent the law allows. These terms are governed by South African law, and they do not limit your rights under the Consumer Protection Act. This pilot text should be reviewed by a legal adviser before a public launch.</p>
        <p>Questions: <a href="mailto:mabilaetrolley@gmail.com">mabilaetrolley@gmail.com</a>. See also our <a href="/privacy">privacy notice</a> and <a href="/returns">returns and refunds</a>.</p>
      </div>
    </main>
  );
}
