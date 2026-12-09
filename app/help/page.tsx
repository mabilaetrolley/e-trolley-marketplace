export const metadata = { title: "Help centre | E-Trolley" };

const FAQ: [string, string][] = [
  ["How does delivery work?", "Each store packs its own part of your order and a local driver delivers it. If you order from two stores, you get two deliveries and pay two delivery fees."],
  ["How much is delivery?", "R25 for the first kilometre, plus R3 per km up to 5 km and R4 per km from 5 to 10 km. For example, 5 km costs R37. We do not deliver beyond 10 km yet."],
  ["How do I pay?", "By card or instant EFT through PayFast. We never see your card details."],
  ["I paid but my order still says awaiting payment.", "Wait a minute and refresh. PayFast confirms payments to us directly. If it still has not updated after 10 minutes, email us with your order number."],
  ["A store rejected part of my order.", "You are refunded for that part, including its delivery fee. You will see the refund status on your order page and get a notification once it is paid."],
  ["Where is my driver?", "Your order page shows each store's progress and your driver's first name and vehicle. Live map tracking is coming later."],
  ["How do I sell on E-Trolley?", "Create an account, open the Sell page, register your store and upload your documents. We review every store before it goes live."],
  ["How do I become a driver?", "Create an account, open Drive, apply with your phone number and vehicle details, and upload your ID and licence. You can take jobs once we approve you."],
];

export default function Help() {
  return (
    <main className="page">
      <div className="card">
        <h1>Help centre</h1>
        {FAQ.map(([q, a]) => (
          <div key={q}>
            <h3>{q}</h3>
            <p>{a}</p>
          </div>
        ))}
        <h3>Still stuck?</h3>
        <p>Email <a href="mailto:mabilaetrolley@gmail.com">mabilaetrolley@gmail.com</a> with your order number. Read our <a href="/terms">terms</a>, <a href="/privacy">privacy notice</a> and <a href="/returns">returns and refunds</a>.</p>
      </div>
    </main>
  );
}
