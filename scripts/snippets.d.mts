export interface Snippet {
  path: string;
  /** the line to look at, by its number in the file */
  mark: number;
  cuts: { start: number; end: number; code: string }[];
}
export function build(): Record<string, Snippet>;
