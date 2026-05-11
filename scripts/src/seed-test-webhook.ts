const BASE_URL = "http://localhost:80";
const WEBHOOK_URL = `${BASE_URL}/api/webhooks/payment-notification`;
const LOGS_URL = `${BASE_URL}/api/webhooks/logs`;

const testPayload = {
  payment_id: 2877239,
  amount: 0,
  payment_method: "None",
  products: [
    { ticket_id: 14339369, ticket_name: "Week Ticket Wed-Fri" },
    { ticket_id: 14339372, ticket_name: "Week Ticket Wed-Fri" },
    { ticket_id: 14339375, ticket_name: "Transport Support OVERTOOM" },
    { ticket_id: 14339378, ticket_name: "Transport Support OVERTOOM" },
    { ticket_id: 14339381, ticket_name: "Week Ticket Wed-Fri" },
    { ticket_id: 14339384, ticket_name: "Transport Support ZUID" },
  ],
  products_summary: [
    { name: "Week Ticket Wed-Fri", quantity: 3, price_per_piece: 0, total_price: 0 },
    { name: "Transport Support OVERTOOM", quantity: 2, price_per_piece: 0, total_price: 0 },
    { name: "Transport Support ZUID", quantity: 1, price_per_piece: 0, total_price: 0 },
  ],
  payer_name: "Wesly de Ruiter",
  payer_email: "wesly@chipta.com",
  payer_answers: [
    { question: "Accept_terms", answer: "Accept" },
    { question: "Commercial_emails", answer: "" },
    { question: "Service_email", answer: "Consent" },
    { question: "Confirm", answer: "Confirmed" },
    { question: "Other", answer: "" },
    { question: "Source", answer: "Word_of_mouth" },
    { question: "Additional_Notes", answer: "" },
    { question: "Conditions", answer: "\"Nina:Peanut allergy (severe), asthma (inhaler carried) / Jeremy:None\"" },
    { question: "Phone", answer: "12345678" },
    { question: "Languages", answer: "Nina:NL,EN / Jeremy:EN" },
    { question: "School", answer: "Nina:School1 / Jeremy:School2" },
    { question: "DOB", answer: "Nina:2021-06-04 / Jeremy: 2022-03-21" },
    { question: "Name", answer: "Nina / Jeremy" },
    { question: "location", answer: "NL, 1234AB" },
  ],
  referrer: "b''",
};

async function run() {
  console.log("Stap 1: Alle webhook logs verwijderen...");
  const deleteResp = await fetch(`${BASE_URL}/api/webhooks/clear`, { method: "DELETE" });
  if (deleteResp.ok) {
    const result = await deleteResp.json();
    console.log("  Verwijderd:", result);
  } else {
    console.log("  Waarschuwing: kon logs niet verwijderen (status", deleteResp.status + ")");
  }

  console.log("Stap 2: Testdata versturen...");
  const resp = await fetch(WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(testPayload),
  });
  const result = await resp.json();
  console.log("  Response:", JSON.stringify(result));

  console.log("Stap 3: Controleren...");
  const logsResp = await fetch(`${LOGS_URL}?limit=1`);
  const logs = await logsResp.json();
  console.log("  Totaal logs:", logs.total);

  const devDomain = process.env["REPLIT_DEV_DOMAIN"];
  const viewUrl = devDomain
    ? `https://${devDomain}/api/webhooks/payments`
    : `${BASE_URL}/api/webhooks/payments`;
  console.log("Klaar! Bekijk:", viewUrl);
}

run().catch((err) => {
  console.error("Fout:", err);
  process.exit(1);
});
