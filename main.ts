/**
 * Byte-Exact First-Wins — JSON Cleanup Sprint (Node 22, standard library only)
 *
 * Contract: stdin holds a JSON array of objects, always valid, every `id`
 * a safe integer. Keep the FIRST record for each id (later duplicates may
 * carry different data and must be dropped), sort the survivors by
 * ascending numeric id (negatives numerically, never lexicographically),
 * and write the resulting JSON array to stdout with every field preserved.
 * The empty array is allowed.
 *
 * Variants considered in-session:
 *  1. JSON.parse + Map + sort. Correct on values, but it builds a whole
 *     object graph only to throw most of it away, and re-serialising
 *     rewrites the records: number spellings normalise (1.0 -> 1,
 *     1e3 -> 1000, -0 -> 0) and integer-like keys are reordered ahead of
 *     string keys by the language's own property ordering. "Every field
 *     preserved" deserves better than "every field, respelled".
 *  2. Raw-span scanner (chosen). One pass over the input text finds each
 *     record's exact byte span and its top-level id, without building any
 *     objects. Survivors are emitted as their original text, so every
 *     field, key order, number spelling, string escape and nested value
 *     survives byte-for-byte. The only allocations are three flat arrays
 *     (ids, spans, sort order) plus the output string.
 *  3. Radix sort over the 54-bit safe-integer range. Linear instead of
 *     m log m, but multi-pass bucketing over sign-flipped keys is far
 *     more code to get subtly wrong, and sorting is not the bottleneck
 *     next to reading and writing the text itself. Rejected for clarity.
 *
 * Correctness notes:
 *  - Only a key at depth 1 (directly inside the record object) can be the
 *    id. A nested {"id": ...} or a string containing `"id": 5` is data,
 *    never the record's identity, because strings are skipped as whole
 *    tokens (escapes honoured) and depth is tracked through {} and [].
 *  - First wins: an id enters the Set only with its first record; later
 *    records with that id are scanned past and never stored. Set uses
 *    SameValueZero, so -0 and 0 are the same id, as they should be.
 *  - The sort comparator compares relationally, never by subtraction:
 *    at the safe-integer extremes a difference exceeds the safe range
 *    and rounds, while `<` / `>` on safe integers is always exact.
 *    Ids are unique after dedupe, so the comparator never ties.
 *  - If a record somehow repeats the "id" key, the last one is taken,
 *    matching JSON.parse semantics for the record's identity.
 *
 * Complexity: O(n + m log m) time for n input characters and m surviving
 * records; O(m) extra space beyond the input and output strings.
 */
import { readFileSync } from "node:fs";

/** Index just past the closing quote of the string opening at `i`. */
function skipString(s: string, i: number): number {
  i++; // opening quote
  while (i < s.length) {
    const c = s[i];
    if (c === "\\") i += 2; // escaped char can never close the string
    else if (c === '"') return i + 1;
    else i++;
  }
  return i; // unreachable on valid input
}

function skipWhitespace(s: string, i: number): number {
  while (i < s.length && (s[i] === " " || s[i] === "\t" || s[i] === "\n" || s[i] === "\r")) i++;
  return i;
}

/** True when the string token s[start..end) is the key "id". */
function isIdKey(s: string, start: number, end: number): boolean {
  if (end - start === 4) return s[start + 1] === "i" && s[start + 2] === "d";
  // An escaped spelling of the key (backslash-u escapes for i or d)
  // is still the same key once decoded; decode only this rare form.
  const token = s.slice(start, end);
  return token.includes("\\") && JSON.parse(token) === "id";
}

/**
 * Scan one record object starting at `start` (its `{`).
 * Returns [index just past its matching `}`, its top-level id].
 */
function scanRecord(s: string, start: number): [number, number] {
  let depth = 0;
  let id = 0;
  let i = start;
  while (i < s.length) {
    const c = s[i];
    if (c === '"') {
      const tokenStart = i;
      i = skipString(s, i);
      if (depth === 1) {
        // A depth-1 string followed by ':' is a key of this record.
        // (A depth-1 string value is followed by ',' or '}' instead.)
        const colon = skipWhitespace(s, i);
        if (s[colon] === ":" && isIdKey(s, tokenStart, i)) {
          let j = skipWhitespace(s, colon + 1);
          const valueStart = j;
          while (j < s.length && "-+0123456789.eE".includes(s[j])) j++;
          // Safe integers parse exactly, however they are spelled
          // (42, 42.0 and 4.2e1 are the same id).
          id = Number(s.slice(valueStart, j));
          i = j;
        }
      }
      continue;
    }
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") {
      depth--;
      if (depth === 0) return [i + 1, id];
    }
    i++;
  }
  return [i, id]; // unreachable on valid input
}

function main(): void {
  const input = readFileSync(0, "utf8");

  // Tolerate a BOM and a completely empty stdin as an empty array;
  // the contract itself always sends a valid JSON array.
  let i = skipWhitespace(input, input.charCodeAt(0) === 0xfeff ? 1 : 0);
  if (i >= input.length) {
    process.stdout.write("[]");
    return;
  }

  const seen = new Set<number>();
  const ids: number[] = [];
  const spans: number[] = []; // interleaved [start, end) per survivor

  i++; // consume '['
  for (;;) {
    i = skipWhitespace(input, i);
    if (i >= input.length || input[i] === "]") break;
    if (input[i] === ",") {
      i++;
      continue;
    }
    const start = i;
    const [end, id] = scanRecord(input, start);
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
      spans.push(start, end);
    }
    i = end;
  }

  // Sort survivor indices by id; records themselves never move or copy
  // until the single output join below.
  const order = Array.from({ length: ids.length }, (_, k) => k);
  order.sort((a, b) => (ids[a] < ids[b] ? -1 : ids[a] > ids[b] ? 1 : 0));

  const parts = order.map((k) => input.slice(spans[2 * k], spans[2 * k + 1]));
  process.stdout.write("[" + parts.join(",") + "]");
}

main();
