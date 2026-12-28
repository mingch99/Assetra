import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MAX_CSV_ROWS, parseHoldingsCsv } from "@/lib/holdings-csv";

const HEADER = "symbol,type,quantity,avg_cost,name,group";

function parse(...lines: string[]) {
  return parseHoldingsCsv([HEADER, ...lines].join("\n"));
}

function errorsOf(result: ReturnType<typeof parseHoldingsCsv>) {
  assert.ok(!result.ok, "expected the file to be rejected");
  return result.errors.map(({ code, row, column }) => [code, row, column]);
}

test("reads the template users download", () => {
  const result = parseHoldingsCsv(
    readFileSync("public/holdings-import-template.csv", "utf8")
  );
  assert.ok(result.ok);
  assert.deepEqual(result.rows[0], {
    symbol: "AAPL",
    type: "Stock",
    quantity: 10,
    avgCost: 175.5,
    name: "Apple Inc.",
    group: "Tech",
  });
  assert.equal(result.rows.length, 2);
});

test("accepts Excel output: BOM, CRLF, quotes, any column order, blank lines", () => {
  const result = parseHoldingsCsv(
    '\uFEFFName,AVG_COST, quantity ,type,symbol,notes\r\n"Berkshire, Class B",0,1.5,stock, brk.b ,x\r\n,,,,,\r\n'
  );
  assert.ok(result.ok);
  assert.deepEqual(result.rows, [
    {
      symbol: "BRK.B",
      type: "Stock",
      quantity: 1.5,
      avgCost: 0,
      name: "Berkshire, Class B",
      group: null,
    },
  ]);
});

test("uses the symbol when the name is empty", () => {
  const result = parse("VOO,ETF,1,400,,");
  assert.ok(result.ok);
  assert.equal(result.rows[0].name, "VOO");
});

test("reports every error with its spreadsheet row, and returns no rows", () => {
  const result = parse(
    "AAPL,Stock,10,175,,",
    ",,,,,",
    "2330.TW,Stock,1,1,,",
    "BTC,Crypto,0,-1,,",
    "MSFT,Stock,,abc,,"
  );
  assert.deepEqual(errorsOf(result), [
    ["invalid_symbol", 4, "symbol"],
    ["invalid_type", 5, "type"],
    ["invalid_quantity", 5, "quantity"],
    ["invalid_avg_cost", 5, "avg_cost"],
    ["required", 6, "quantity"],
    ["invalid_avg_cost", 6, "avg_cost"],
  ]);
});

for (const number of ["1e3", "0x10", "$5", '"1,234"', "Infinity", "-1", "5."]) {
  test(`rejects ${number} as a quantity`, () => {
    assert.deepEqual(errorsOf(parse(`AAPL,Stock,${number},1,,`)), [
      ["invalid_quantity", 2, "quantity"],
    ]);
  });
}

test("rejects an unquoted thousands separator instead of shifting columns", () => {
  assert.deepEqual(errorsOf(parse("AAPL,Stock,10,1,234.50,Apple,Tech")), [
    ["too_many_fields", 2, null],
  ]);
});

test("allows the same symbol in different groups", () => {
  const result = parse("AMZN,Stock,1,1,,", "AMZN,Stock,2,2,,AlphaPicks");
  assert.ok(result.ok);
  assert.deepEqual(
    result.rows.map((row) => [row.symbol, row.group]),
    [
      ["AMZN", null],
      ["AMZN", "AlphaPicks"],
    ]
  );
});

test("rejects the same symbol twice in one group", () => {
  const rows = ["AAPL,Stock,1,1,,Tech", "aapl,Stock,2,2,,tech"];
  assert.deepEqual(errorsOf(parse(...rows)), [
    ["duplicate_holding", 3, "symbol"],
  ]);
});

test("rejects unusable files", () => {
  const cases: [string, string][] = [
    ["", "missing_column"],
    [HEADER, "empty"],
    [`${HEADER}\nAAPL,Stock,1,1,\uFFFD\uFFFD,`, "not_utf8"],
    [`${HEADER}\nAAPL,Stock,1,1,"Apple,`, "malformed"],
    [`${HEADER}\n${"x".repeat(101 * 1024)}`, "too_large"],
    [
      [HEADER, ...Array(MAX_CSV_ROWS + 1).fill("AAPL,Stock,1,1,,")].join("\n"),
      "too_many_rows",
    ],
  ];
  for (const [text, code] of cases) {
    assert.equal(errorsOf(parseHoldingsCsv(text))[0][0], code);
  }
});
