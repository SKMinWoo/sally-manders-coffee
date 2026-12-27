// What each fixture on the cutaway stands for, in pin order. One list for the tags, the plates and
// the card, so they all say the same thing. `claim` is the back-office card it links to (an id in
// server/office/claims.ts) and `figure` which of that card's figures the plate shows.

export type FixtureKey =
  | "door" | "boards" | "till" | "scanner" | "rail" | "machine" | "desk" | "cabinet" | "certificate" | "clock" | "van" | "pantry" | "dining";

export interface Fixture {
  key: FixtureKey;
  title: string;
  /** what it is in the system, in plain words: shown first, with the café part (`title`) after it */
  tech: string;
  blurb: string;
  claim: string;
  /** index into the claim's figures; omitted when the plate shows something of its own */
  figure?: number;
  links?: { label: string; href: string }[];
}

export const FIXTURES: readonly Fixture[] = [
  {
    key: "door", title: "The front door", tech: "The public API", claim: "full-stack", figure: 1,
    blurb: "The way in for other programs: a versioned, read-only API, documented as OpenAPI. The guests, the live charts and the résumé site all read from it.",
    links: [{ label: "Read the API", href: "/docs" }],
  },
  {
    key: "boards", title: "The menu boards", tech: "The menu endpoint", claim: "full-stack",
    blurb: "Painted from the menu table and cached, so a rush costs the pantry one read every few minutes.",
    links: [{ label: "See the menu", href: "/order" }],
  },
  {
    key: "till", title: "The till", tech: "Order intake", claim: "full-stack", figure: 0,
    blurb: "Checks each order, prices it from the menu and stores it once, however many times it is sent. Twenty at the same moment can’t get past its limits.",
    links: [{ label: "Order ahead", href: "/order" }],
  },
  {
    key: "scanner", title: "The scanner", tech: "Barcode validation", claim: "barcode", figure: 0,
    blurb: "Every ticket carries a Code 128 barcode. The browser tests read each one back off a screenshot, and refuse the damaged ones.",
  },
  {
    key: "rail", title: "The ticket rail", tech: "The order queue", claim: "full-stack",
    blurb: "A ticket goes up when an order is placed and comes down when it's ready. The wait it quotes rises with the hour's load.",
  },
  {
    key: "machine", title: "The machine", tech: "A twelve-factor app", claim: "re-architecture", figure: 0,
    blurb: "Makes every drink: one Next.js app built as domain modules, each with one way in, and a lint rule that stops them reaching into each other.",
  },
  {
    key: "desk", title: "The brief", tech: "A brief with a guard", claim: "ai-adoption", figure: 1,
    blurb: "Each morning a model (Gemini's free tier) drafts the manager's brief when it has a key, and a template writes it when it doesn't. A guard checks that every number in it came from the pantry, and turns back any draft that wrote its own.",
  },
  {
    key: "cabinet", title: "The ledgers", tech: "Server-side Excel export", claim: "excel-export", figure: 0,
    blurb: "Any span of days, streamed into a workbook a manager would actually open, and refused if a single check doesn't add up.",
  },
  {
    key: "certificate", title: "The certificate", tech: "CI quality gates", claim: "quality-gates", figure: 0,
    blurb: "No release without it: types, lint, unit and browser tests, screenshot baselines, the coverage bar and an audit of what ships.",
  },
  {
    key: "clock", title: "The clock", tech: "An uptime probe", claim: "zero-downtime", figure: 0,
    blurb: "Once an hour a machine at GitHub asks the shop if it’s up, database included, and keeps every answer. Another watches each new version go live, asking every second, so a visitor cut off would be counted.",
  },
  {
    key: "van", title: "The truck", tech: "Deploys", claim: "aks", figure: 0,
    blurb: "The shop packed for the road: on every change it goes into a container image, and Argo CD deploys it from a Helm chart to a throwaway Kubernetes cluster, which has to answer as this version. The live site ships on Vercel.",
  },
  {
    key: "pantry", title: "The pantry", tech: "Postgres on Neon", claim: "full-stack", figure: 0,
    blurb: "A shelf for each kind of record, kept current by Drizzle migrations. The simulator stocks the day ahead, and every read takes only what has already happened.",
  },
  {
    key: "dining", title: "The dining room", tech: "A load test", claim: "performance", figure: 0,
    blurb: "JMeter sends twenty visitors through every page and the API for three minutes, against a copy built in CI, never the live shop. Each seat stands for a database connection.",
    links: [{ label: "What the test found", href: "/office#performance" }],
  },
];

/** The letter a part wears on the model and in the list beside it. Letters, because the order's stops are numbered. */
export const letterOf = (k: FixtureKey) => String.fromCharCode(65 + FIXTURES.findIndex((f) => f.key === k));

// TODO(Alex): how "Under the hood" reads to a recruiter. The home page's last act lists the
// thirteen fixtures under these headings, in this order, and each line lights its bead on the
// model. Group them the way you'd talk through the system in an interview: by what the visitor
// touches first, by your two roles (full-stack, test engineer), or by the stages an order goes
// through. Every key should appear once; the list beside the model shows the groups one under another.
export const GROUPS: readonly { title: string; keys: readonly FixtureKey[] }[] = [
  { title: "Serving orders", keys: ["door", "boards", "till", "rail", "pantry"] },
  { title: "Testing & quality", keys: ["scanner", "certificate", "dining"] },
  { title: "Shipping & running", keys: ["van", "clock", "machine"] },
  { title: "AI & data", keys: ["desk", "cabinet"] },
];
