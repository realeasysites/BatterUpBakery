// Card orders through Square. A card order is only a real order once Square says it's paid:
// that's when Loreen gets her "New order" email and the customer gets their confirmation.
// People who back out of Square's page never trigger emails; they show in the dashboard
// under "Didn't finish paying" with their pay link, and get one friendly reminder email.
const { db } = require('../db');
const square = require('./square');
const { sendOrderEmails, sendPayReminder } = require('./mailer');

function orderFromRow(r) {
  return {
    code: r.code, name: r.name, phone: r.phone, email: r.email, notes: r.notes,
    fulfillment: r.fulfillment, fulfillment_label: r.fulfillment_label || r.stop_label || r.ship_address || r.fulfillment,
    items: JSON.parse(r.items_json), total_cents: r.total_cents, pay_method: r.pay_method, paid: !!r.paid, pay_url: r.pay_url
  };
}

// Send the order emails exactly once.
function emailOnce(code) {
  const claimed = db.prepare('UPDATE orders SET emailed = 1 WHERE code = ? AND emailed = 0').run(code).changes;
  if (!claimed) return;
  const r = db.prepare('SELECT * FROM orders WHERE code = ?').get(code);
  sendOrderEmails(orderFromRow(r));
}

// Ask Square whether this card order is paid; if it just became paid, send the emails.
async function check(code) {
  const r = db.prepare('SELECT code, paid, square_order_id FROM orders WHERE code = ?').get(code);
  if (!r) return false;
  if (!r.paid && r.square_order_id && square.configured()) {
    try {
      if (await square.isPaid(r.square_order_id)) db.prepare('UPDATE orders SET paid = 1 WHERE code = ?').run(code);
    } catch (e) { console.error(`order ${code}: payment check failed: ${e.message}`); }
  }
  const now = db.prepare('SELECT paid FROM orders WHERE code = ?').get(code);
  if (now.paid) emailOnce(code);
  return !!now.paid;
}

const REMIND_AFTER_MIN = 30;
let running = false;
async function sweep() {
  if (running || !square.configured()) return;
  running = true;
  try {
    const pending = db.prepare(`SELECT code FROM orders WHERE pay_method = 'card' AND paid = 0 AND square_order_id IS NOT NULL
      AND status != 'cancelled' AND created_at >= datetime('now', '-4 days') ORDER BY created_at DESC LIMIT 40`).all();
    for (const p of pending) await check(p.code);
    // One reminder to people who started checkout but never paid.
    const stale = db.prepare(`SELECT * FROM orders WHERE pay_method = 'card' AND paid = 0 AND reminded = 0 AND email IS NOT NULL
      AND pay_url IS NOT NULL AND status != 'cancelled' AND created_at <= datetime('now', '-${REMIND_AFTER_MIN} minutes')
      AND created_at >= datetime('now', '-2 days')`).all();
    for (const r of stale) {
      if (!db.prepare('UPDATE orders SET reminded = 1 WHERE code = ? AND reminded = 0').run(r.code).changes) continue;
      // Skip if the same email already has a paid order since then (they started over and finished).
      const redo = db.prepare("SELECT 1 FROM orders WHERE lower(email) = lower(?) AND paid = 1 AND created_at >= ?").get(r.email, r.created_at);
      if (!redo) await sendPayReminder(orderFromRow(r));
    }
  } catch (e) {
    console.error('payment sweep failed', e.message);
  } finally { running = false; }
}

function start() {
  setTimeout(sweep, 20 * 1000);
  setInterval(sweep, 2 * 60 * 1000);
}

module.exports = { check, sweep, start, emailOnce };
