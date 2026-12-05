// Sales & tax report: website orders (and wholesale invoices when invoicing is on)
// for a week, month, quarter, year or custom dates. Dates are Maine dates of when the order was placed.
const express = require('express');
const { db } = require('../db');
const { requireAdmin } = require('../lib/auth');

const router = express.Router();
const d = (iso) => new Date(iso + 'T12:00:00Z');
const iso = (dt) => dt.toISOString().slice(0, 10);
const isoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const todayMaine = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
function range(period, s, from, to) {
  if (period === 'custom') { let a = isoDate(from) ? from : s, b = isoDate(to) ? to : a; return a > b ? [b, a] : [a, b]; }
  const x = d(s), y = x.getUTCFullYear(), m = x.getUTCMonth();
  if (period === 'week') { const mon = new Date(x); mon.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); const sun = new Date(mon); sun.setUTCDate(mon.getUTCDate() + 6); return [iso(mon), iso(sun)]; }
  if (period === 'month') return [iso(new Date(Date.UTC(y, m, 1, 12))), iso(new Date(Date.UTC(y, m + 1, 0, 12)))];
  if (period === 'quarter') { const q = Math.floor(m / 3) * 3; return [iso(new Date(Date.UTC(y, q, 1, 12))), iso(new Date(Date.UTC(y, q + 3, 0, 12)))]; }
  return [`${y}-01-01`, `${y}-12-31`];
}
// created_at is stored in UTC; convert to the Maine calendar date.
const maineDay = (utc) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(utc.replace(' ', 'T') + 'Z'));

router.get('/api/admin/sales', requireAdmin, (req, res) => {
  const period = ['week', 'month', 'quarter', 'year', 'custom'].includes(req.query.period) ? req.query.period : 'month';
  const date = isoDate(req.query.date) ? req.query.date : todayMaine();
  const [from, to] = range(period, date, req.query.from, req.query.to);
  const rows = db.prepare("SELECT * FROM orders WHERE status != 'cancelled' AND NOT (pay_method = 'card' AND paid = 0) AND created_at >= datetime(?, '-1 day') AND created_at < datetime(?, '+2 day')").all(from, to)
    .filter((o) => { const day = maineDay(o.created_at); return day >= from && day <= to; });
  const web = { orders: rows.length, sales_cents: 0, tax_cents: 0, shipping_cents: 0, total_cents: 0, paid_cents: 0, unpaid_cents: 0, wholes: 0, packs: 0, no_tax_orders: 0, by: {} };
  for (const o of rows) {
    const items = JSON.parse(o.items_json || '[]');
    let tax = 0, ship = 0, sales = 0;
    for (const it of items) {
      if (it.type === 'tax') tax += it.line_cents;
      else if (it.type === 'shipping') ship += it.line_cents;
      else { sales += it.line_cents; if (it.type === 'whole') web.wholes += it.qty; else web.packs += it.qty; }
    }
    if (!items.some((it) => it.type === 'tax')) web.no_tax_orders++;
    web.sales_cents += sales; web.tax_cents += tax; web.shipping_cents += ship; web.total_cents += o.total_cents;
    if (o.paid) web.paid_cents += o.total_cents; else web.unpaid_cents += o.total_cents;
    const how = o.fulfillment === 'ship' ? 'Shipping' : o.fulfillment === 'pickup' ? 'BUB Shed pickup' : 'Route meet-up';
    const b = web.by[how] = web.by[how] || { orders: 0, cents: 0 }; b.orders++; b.cents += o.total_cents;
  }
  let wholesale = null;
  if (process.env.WHOLESALE_ENABLED === '1') {
    const inv = db.prepare('SELECT total_cents, status FROM ws_invoices WHERE invoice_date BETWEEN ? AND ?').all(from, to);
    wholesale = { invoices: inv.length, total_cents: inv.reduce((t, i) => t + i.total_cents, 0), paid_cents: inv.filter((i) => i.status === 'paid').reduce((t, i) => t + i.total_cents, 0) };
  }
  res.json({ period, from, to, web, wholesale, grand_cents: web.total_cents + (wholesale ? wholesale.total_cents : 0) });
});

module.exports = router;
