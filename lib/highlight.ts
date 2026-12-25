// Colours for the few lines of code the home page shows. It reads one line at a time and knows only
// what those lines use (TypeScript, JSX, YAML), which is a page of code instead of a library: the
// alternative was a highlighter many times the size of everything it would colour.

export type Kind = "plain" | "comment" | "string" | "keyword" | "number" | "call";
export type Token = { kind: Kind; text: string };

const KEYWORDS =
  "as async await catch const else export extends false for from function if import in let new null of return throw true try type typeof undefined";

const TS = new RegExp(
  [
    String.raw`(?<comment>\/\/.*|\/?\*\*?(?: .*|\/)?$)`,
    String.raw`(?<string>"[^"]*"|'[^']*'|\x60[^\x60]*\x60)`,
    String.raw`(?<keyword>\b(?:${KEYWORDS.replaceAll(" ", "|")})\b)`,
    String.raw`(?<number>\b\d[\d_.]*\b)`,
    String.raw`(?<call>\b[A-Za-z_$][\w$]*(?=\())`,
  ].join("|"),
  "g",
);

// in YAML a key reads as the keyword it is to the reader
const YAML = /(?<comment>(?:^|(?<=\s))#.*)|(?<string>"[^"]*"|'[^']*')|(?<keyword>(?<=^\s*(?:- )?)[\w-]+(?=:(?:\s|$)))/g;

/** One line in coloured pieces; joined back together they are the line, character for character. */
export function highlight(line: string, lang: "ts" | "yaml"): Token[] {
  const out: Token[] = [];
  let at = 0;
  for (const m of line.matchAll(lang === "ts" ? TS : YAML)) {
    if (m.index > at) out.push({ kind: "plain", text: line.slice(at, m.index) });
    const kind = Object.entries(m.groups!).find(([, v]) => v !== undefined)![0] as Kind;
    out.push({ kind, text: m[0] });
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push({ kind: "plain", text: line.slice(at) });
  return out;
}
