// What the guard can't see. The guard makes sure every number in a brief is the database's; these
// checks ask whether the sentence around it is true and readable once the numbers are in. They
// score drafts for the evals (evals/brief/README.md) and turn nothing back in production.
//
// Each is a plain rule over the draft and the day's figures, so a score costs nothing and never
// changes between runs. They catch the faults real drafts have had, not every fault there could be.

import { parts } from "./guard";
import type { BriefFigure } from "./figures";

export const CHECKS = {
  direction: "Says which way a change went, when the figure already does: “an increase of up 11%”, “an increase of down 3%”",
  weekdayTwice: "Gives the day twice: “On Tuesday, Tue 1 Dec”",
  wrongItem: "Names an item as the best seller that wasn't",
  wrongScope: "Puts a whole day's figure in its busiest hour",
  unsupported: "Claims something no figure shows: a cause, a habit, “once again”, “steady”",
  noTotal: "Never says how many orders or how much in takings",
  shape: "Isn't two to four sentences, or opens with a greeting",
} as const;

export type Check = keyof typeof CHECKS;

const WAY = "increas(?:e|ed|es|ing)|ris(?:e|es|ing)|rose|gain(?:s|ed|ing)?|gr(?:ew|owth|owing)|jump(?:s|ed|ing)?|climb(?:s|ed|ing)?|up|decreas(?:e|ed|es|ing)|drop(?:s|ped|ping)?|dip(?:s|ped|ping)?|declin(?:e|ed|es|ing)|f(?:all|alls|ell|alling)|down";
const DIRECTION = new RegExp(`\\b(?:${WAY})\\s+(?:(?:of|by|to|at)\\s+)?\\{(?:orders|takings)Change\\}`, "i");
const WEEKDAY_TWICE = /\{weekday\},?\s+(?:on\s+)?\{date\}|\{date\},?\s+(?:a\s+)?\{weekday\}/;
const WRONG_SCOPE = /\{(?:orders|takings|topItemSold)\}[^{}.,;]*\b(?:during|in|at|over)\b[^{}.,;]*\{busiestHour\}/;
const UNSUPPORTED = /\b(?:again|remain(?:s|ed|ing)?|as usual|usually|always|on schedule|stead(?:y|ily)|continu(?:e|es|ed|ing)|because|due to|thanks to|weather|rain(?:y|ed)?|sun(?:ny|shine)|holidays?|events?)\b/i;
const GREETING = /^(?:hi|hey|hello|good morning|morning|team|dear)\b/i;

/** The words of a draft that name something on the menu, longest names first, so a chai latte isn't a latte. */
function itemsNamed(words: string, menu: readonly string[]): string[] {
  const found: string[] = [];
  let rest = words.toLowerCase();
  for (const name of [...menu].sort((a, b) => b.length - a.length)) {
    const cut = rest.replace(new RegExp(`\\b${name.toLowerCase()}s?\\b`, "g"), " ");
    if (cut !== rest) found.push(name);
    rest = cut;
  }
  return found;
}

/** The checks a draft fails, in the order they're listed. `menu` is every item's name. */
export function flaws(draft: string, figures: readonly Pick<BriefFigure, "key" | "display">[], menu: readonly string[]): Check[] {
  const top = figures.find((f) => f.key === "topItem")?.display;
  const words = draft.replace(/\{[A-Za-z]+\}/g, " ");
  // filled in first, so the full stop in "$6.79" isn't the end of a sentence: one ends before a space or the end
  const filled = parts(draft, figures).map((p) => (typeof p === "string" ? p : p.display)).join("");
  const sentences = filled.split(/[.!?](?=\s|$)/).filter((s) => s.trim()).length;
  const failed: Record<Check, boolean> = {
    direction: DIRECTION.test(draft),
    weekdayTwice: WEEKDAY_TWICE.test(draft),
    wrongItem: itemsNamed(words, menu).some((name) => name !== top),
    wrongScope: WRONG_SCOPE.test(draft),
    unsupported: UNSUPPORTED.test(words),
    noTotal: !/\{(?:orders|takings)\}/.test(draft),
    shape: sentences < 2 || sentences > 4 || GREETING.test(draft),
  };
  return (Object.keys(CHECKS) as Check[]).filter((c) => failed[c]);
}
