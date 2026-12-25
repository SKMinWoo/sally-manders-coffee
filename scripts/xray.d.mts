export interface XrayPart {
  code: { path: string; lines: number }[];
  tests: { path: string; count: number }[];
}
export function build(): Record<string, XrayPart>;
