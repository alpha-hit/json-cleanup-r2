// Local checks: node test.mjs   (spawns `node main.ts` exactly as the
// grader does, feeding each case on stdin and comparing stdout.)
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
let passed = 0;
let failed = 0;

function check(name, input, expected) {
  const run = spawnSync(process.execPath, [join(here, "main.ts")], {
    input,
    encoding: "utf8",
  });
  const ok = run.status === 0 && run.stdout === expected;
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}\n  input:    ${input}\n  expected: ${expected}\n  got:      ${run.stdout} (exit ${run.status}) ${run.stderr}`);
  }
}

check("empty array", "[]", "[]");
check("empty with whitespace", "  [ \n ]  ", "[]");
check("single record", '[{"id":7,"name":"a"}]', '[{"id":7,"name":"a"}]');
check(
  "first duplicate wins, numeric sort with negatives",
  '[{"id":10,"v":"ten"},{"id":-2,"v":"neg"},{"id":10,"v":"LATE"},{"id":3,"v":"three"}]',
  '[{"id":-2,"v":"neg"},{"id":3,"v":"three"},{"id":10,"v":"ten"}]',
);
check(
  "lexicographic trap: 2 before 10, -10 before -2",
  '[{"id":10},{"id":2},{"id":-2},{"id":-10},{"id":0}]',
  '[{"id":-10},{"id":-2},{"id":0},{"id":2},{"id":10}]',
);
check(
  "safe-integer extremes",
  '[{"id":9007199254740991},{"id":-9007199254740991},{"id":9007199254740990},{"id":0}]',
  '[{"id":-9007199254740991},{"id":0},{"id":9007199254740990},{"id":9007199254740991}]',
);
check(
  "nested id is data, not identity",
  '[{"id":5,"child":{"id":1}},{"id":1,"child":{"id":5}}]',
  '[{"id":1,"child":{"id":5}},{"id":5,"child":{"id":1}}]',
);
check(
  "braces, brackets and fake id inside strings",
  '[{"id":2,"note":"} ] \\"id\\": 99 {"},{"id":1,"note":"\\\\"}]',
  '[{"id":1,"note":"\\\\"},{"id":2,"note":"} ] \\"id\\": 99 {"}]',
);
check(
  "arrays of objects inside a record",
  '[{"id":3,"tags":[{"id":9},{"id":8}]},{"id":4,"tags":[]}]',
  '[{"id":3,"tags":[{"id":9},{"id":8}]},{"id":4,"tags":[]}]',
);
check(
  "every field preserved byte-for-byte (key order, number spelling, escapes)",
  '[{"z":1.0,"2":"int-like key stays put","id":1e1,"a":"\\u00e9"},{"id":2,"b":null,"c":true,"d":[1.50,-0]}]',
  '[{"id":2,"b":null,"c":true,"d":[1.50,-0]},{"z":1.0,"2":"int-like key stays put","id":1e1,"a":"\\u00e9"}]',
);
check(
  "-0 and 0 are the same id, first wins",
  '[{"id":-0,"v":"first"},{"id":0,"v":"second"},{"id":-1}]',
  '[{"id":-1},{"id":-0,"v":"first"}]',
);
check(
  "pretty-printed input, id not first key",
  '[\n  { "name": "x",\n    "id" : 8 },\n  { "name": "y", "id": -3 }\n]',
  '[{ "name": "y", "id": -3 },{ "name": "x",\n    "id" : 8 }]',
);
check(
  "escaped id key still counts as id",
  '[{"\\u0069d":4,"v":"esc"},{"id":4,"v":"plain-dupe"},{"id":1}]',
  '[{"id":1},{"\\u0069d":4,"v":"esc"}]',
);
check("empty stdin is treated as empty array", "", "[]");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
