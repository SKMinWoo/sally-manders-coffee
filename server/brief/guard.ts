// The guard: a draft is kept only if every number in it is the database's. The writer never
// writes a figure. It writes {key} where one goes, and the figures are filled in from the day's
// data afterwards, so the rule is short:
//
//   - every {key} must be one of the day's figures;
//   - outside the braces, no digit of any script (\p{N} also catches "½", "²" and "٣");
//   - no number spelled out, since "twice as busy" is a figure too;
//   - and nothing beside a figure that changes it ("{orders}k", "${takings}").
//
// It checks numbers, not reasons. A draft saying the rain kept people in would pass, which is why
// the prompt forbids causes the figures don't show, and why the page says what the guard checks.
// "one" is allowed, because "no one" and "one of" are how people write, unless it measures something
// ("one minute"). So are "first" and "second", and words for an amount that name no number ("a few",
// "both", "most"): the guard can't tell a loose "a few" from a wrong one. Everything else that counts
// is turned back, in every form it takes: hundreds, a fifth, twenties, tripling, tenfold.

const TO_NINE = "two|three|four|five|six|seven|eight|nine";
const TENS = "twent|thirt|fort|fift|sixt|sevent|eight|ninet"; // "twenty", "twenties", "twentieth", "twentyfive"
const TEENS = "ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen";
const SCALES = "hundred|thousand|million|billion|trillion";
const ORDINALS = "third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|(?:thir|four|fif|six|seven|eigh|nine)teenth";

const NUMBER_WORDS = new RegExp(
  "\\b(?:" +
    [
      `(?:${TO_NINE}|${TEENS}|${SCALES})(?:e?s|-?fold)?`,
      `(?:${TENS})(?:y(?:-?fold|(?:one|first|second|${TO_NINE}|${ORDINALS})(?:e?s)?)?|ies|ieths?)`,
      `(?:${ORDINALS}|(?:${SCALES})th)s?`,
      "zero(?:e?s|th)?|nought|naught|dozens?|couples?",
      "hal(?:f|ves|ved?|ving)|quarter(?:s|ed|ing)?|twice|thrice",
      "(?:doubl|tripl|trebl|quadrupl|quintupl)(?:e|es|ed|ing|y)",
      "percent|per[ -]cent",
      "one[ -](?:minute|second|dollar|cent)s?",
    ].join("|") +
    ")\\b",
  "i",
);

/** Longest body kept: a brief is a few sentences on a note, not a report. */
export const MAX_CHARS = 700;

const KEY = /\{([A-Za-z]+)\}/g;

export type Verdict = { ok: true; body: string } | { ok: false; reason: string };

const no = (reason: string): Verdict => ({ ok: false, reason });
/** Quoting what the writer wrote, short, so a reason can't carry a paragraph of it. */
const quote = (s: string) => `“${s.length > 24 ? `${s.slice(0, 24)}…` : s}”`;

export function guard(draft: string, keys: ReadonlySet<string>): Verdict {
  // markdown emphasis and line breaks are the writer's habits, not words; a note is one paragraph
  const body = draft.replace(/[*_#`]/g, "").replace(/\s+/g, " ").trim();
  if (!body) return no("it was empty");
  if (body.length > MAX_CHARS) return no("it ran past the length of a note");

  let used = 0;
  for (const [, key] of body.matchAll(KEY)) {
    if (!keys.has(key!)) return no(`it used {${key}}, which isn't one of the day's figures`);
    used++;
  }
  if (!used) return no("it used none of the day's figures");

  const words = body.replace(KEY, " ");
  if (/[{}]/.test(words)) return no("it left a brace that isn't a figure");
  const digit = /\S*\p{N}\S*/u.exec(words);
  if (digit) return no(`it wrote ${quote(digit[0])} itself`);
  // look-alike letters and invisible characters can't hide a number: "ｔｗｏ" and "tw\u200Bo" are both "two"
  const spelled = NUMBER_WORDS.exec(words.normalize("NFKC").replace(/\p{Cf}/gu, ""));
  if (spelled) return no(`it spelled out ${quote(spelled[0])}`);
  // a figure comes with its own sign and scale, so one added beside it changes it: "${takings}", "{orders}k"
  const sign = /[\p{Sc}%‰]/u.exec(words);
  if (sign) return no(`it added ${quote(sign[0])} to a figure`);
  const scaled = /\{[A-Za-z]+\}(?:k|m|bn|x)\b/i.exec(body);
  if (scaled) return no(`it changed a figure: ${quote(scaled[0])}`);
  return { ok: true, body };
}

/** A kept body, split into words and figures, for a page to render each figure as a link. */
export function parts<F extends { key: string }>(body: string, figures: readonly F[]): (string | F)[] {
  const byKey = new Map(figures.map((f) => [f.key, f]));
  // split with a capture group alternates text, key, text, key, …
  return body.split(/\{([A-Za-z]+)\}/).map((s, i) => (i % 2 ? (byKey.get(s) ?? `{${s}}`) : s)).filter((p) => p !== "");
}
