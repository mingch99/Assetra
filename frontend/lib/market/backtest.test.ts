import assert from "node:assert/strict";
import test from "node:test";
import {
  BACKTEST_BARS,
  BENCHMARK_SYMBOL,
  computeBacktest,
  type PriceBar,
} from "@/lib/market/backtest";

/** Prices moving in a straight line from `from` to `to` over consecutive days. */
function bars(from: number, to: number, count = BACKTEST_BARS): PriceBar[] {
  return Array.from({ length: count }, (_, index) => ({
    date: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
    price: from + ((to - from) * index) / (count - 1),
  }));
}

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
}

const SPY: [string, PriceBar[]] = [BENCHMARK_SYMBOL, bars(500, 550)];

test("weights holdings by their value at the start", () => {
  const result = computeBacktest(
    [
      { symbol: "AAA", quantity: 1 }, // 100 -> 200
      { symbol: "BBB", quantity: 3 }, // 300 -> 300
    ],
    new Map([SPY, ["AAA", bars(100, 200)], ["BBB", bars(100, 100)]])
  );
  assert.equal(result.status, "ok");
  assert.equal(result.points.length, BACKTEST_BARS);
  assert.equal(result.points[0].portfolio, 0);
  assert.equal(result.points[0].benchmark, 0);
  near(result.points.at(-1)!.portfolio, 0.25);
  near(result.points.at(-1)!.benchmark, 0.1);
});

test("adds up a symbol held in several groups", () => {
  const prices = new Map([
    SPY,
    ["AAA", bars(100, 200)],
    ["BBB", bars(100, 100)],
  ] as [string, PriceBar[]][]);
  const split = computeBacktest(
    [
      { symbol: "AAA", quantity: 1 },
      { symbol: "aaa", quantity: 1 },
      { symbol: "BBB", quantity: 2 },
    ],
    prices
  );
  const joined = computeBacktest(
    [
      { symbol: "AAA", quantity: 2 },
      { symbol: "BBB", quantity: 2 },
    ],
    prices
  );
  assert.deepEqual(split, joined);
});

test("matches the benchmark when only the benchmark is held", () => {
  const { points } = computeBacktest(
    [{ symbol: BENCHMARK_SYMBOL, quantity: 7 }],
    new Map([SPY])
  );
  for (const point of points) near(point.portfolio, point.benchmark);
});

test("uses only the last year of prices", () => {
  const { points } = computeBacktest(
    [{ symbol: "AAA", quantity: 1 }],
    new Map([
      [BENCHMARK_SYMBOL, bars(1, 400, 400)],
      ["AAA", bars(1, 400, 400)],
    ])
  );
  assert.equal(points.length, BACKTEST_BARS);
  near(points.at(-1)!.portfolio, 400 / 150 - 1);
});

test("names holdings that did not trade for the whole year", () => {
  const result = computeBacktest(
    [
      { symbol: "NEW", quantity: 100 },
      { symbol: "GONE", quantity: 100 },
      { symbol: "NONE", quantity: 100 },
      { symbol: "AAA", quantity: 1 },
    ],
    new Map([
      SPY,
      ["AAA", bars(100, 200)],
      ["NEW", bars(10, 90).slice(1)],
      ["GONE", bars(10, 90).slice(0, -6)],
    ])
  );
  assert.deepEqual(result.excludedSymbols, ["GONE", "NEW", "NONE"]);
  near(result.points.at(-1)!.portfolio, 1);
});

test("repeats the last price over a short gap", () => {
  const prices = bars(100, 350);
  const { points } = computeBacktest(
    [{ symbol: "AAA", quantity: 1 }],
    new Map([SPY, ["AAA", prices.filter((_, i) => i !== 10 && i < 246)]])
  );
  near(points[10].portfolio, points[9].portfolio);
  near(points[11].portfolio, 0.11);
  near(points.at(-1)!.portfolio, 2.45);
});

test("says why there is nothing to draw", () => {
  const held = [{ symbol: "AAA", quantity: 1 }];
  const status = (...args: Parameters<typeof computeBacktest>) =>
    computeBacktest(...args).status;
  assert.equal(status([], new Map([SPY])), "no_holdings");
  assert.equal(
    status(held, new Map([["AAA", bars(1, 2)]])),
    "no_benchmark"
  );
  assert.equal(
    status(
      held,
      new Map([
        ["AAA", bars(1, 2)],
        [BENCHMARK_SYMBOL, bars(1, 2, 250)],
      ])
    ),
    "no_benchmark"
  );
  assert.equal(status(held, new Map([SPY])), "no_history");
});
