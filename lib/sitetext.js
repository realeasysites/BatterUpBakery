// Website wording the owner can edit in the dashboard (Prices & settings > Website wording).
// Each key maps to an element on the home page marked data-text="<key>".
const TEXTS = [
  {
    "key": "text_eyebrow",
    "label": "Small line above the headline",
    "def": "Small family bakery \u00b7 Litchfield, Maine",
    "max": 80
  },
  {
    "key": "text_headline",
    "label": "Headline",
    "def": "Decadent cheesecake",
    "max": 60
  },
  {
    "key": "text_headline_script",
    "label": "Headline, second line (script)",
    "def": "delivered all over Maine",
    "max": 60
  },
  {
    "key": "text_fresh",
    "label": "Saying in the purple badge",
    "def": "Homemade fresh, never frozen!",
    "max": 80
  },
  {
    "key": "text_intro",
    "label": "Intro under the headline",
    "def": "Dozens of flavors, from Cookie Butter to Brownie Bash. Order a whole cheesecake or a mini variety pack, then pick it up, meet us on our route or have mini packs shipped.",
    "max": 300
  },
  {
    "key": "text_cutoff_sub",
    "label": "Line under the \"Order by\" card",
    "def": "It's yours to enjoy the following week.",
    "max": 120
  },
  {
    "key": "text_facebook",
    "label": "\"What's new\" section text",
    "def": "New seasonal flavors, delivery-day updates and the occasional \"yep, we went there\" cheesecake. Follow along so you don't miss the latest.",
    "max": 300
  },
  {
    "key": "text_story",
    "label": "Our story paragraph",
    "def": "Batter Up Bakery is a family bakery in Litchfield that specializes in one thing: decadent cheesecake. We bake dozens of flavors, add new inspired and seasonal ones to keep it fun, and drive them out to shops all over Maine every week.",
    "max": 600
  }
];
const DEFAULTS = Object.fromEntries(TEXTS.map((t) => [t.key, t.def]));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Swap the wording into the page HTML (server-side, so Google sees it too).
function apply(html, settings) {
  return html.replace(/(data-text="([a-z_]+)"[^>]*>)([^<]*)(<)/g, (m, open, key, old, close) => {
    const v = settings[key];
    return v != null && v.trim() !== '' ? open + esc(v.trim()) + close : m;
  });
}
module.exports = { TEXTS, DEFAULTS, apply };
