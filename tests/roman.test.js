"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  romanToDecimal,
  decimalToRoman,
  detectDirection,
  MIN_VALUE,
  MAX_VALUE,
} = require("../roman.js");

describe("romanToDecimal & decimalToRoman round trip", () => {
  it("round-trips every integer from 1 to 3999", () => {
    for (let n = MIN_VALUE; n <= MAX_VALUE; n++) {
      const toRoman = decimalToRoman(n);
      assert.equal(toRoman.ok, true, `decimalToRoman(${n}) failed`);
      const backToDecimal = romanToDecimal(toRoman.value);
      assert.equal(backToDecimal.ok, true, `romanToDecimal(${toRoman.value}) failed`);
      assert.equal(backToDecimal.value, n);
    }
  });
});

describe("romanToDecimal known values and normalization", () => {
  const cases = [
    ["I", 1],
    ["IV", 4],
    ["IX", 9],
    ["XL", 40],
    ["XC", 90],
    ["CD", 400],
    ["CM", 900],
    ["XIV", 14],
    ["XLII", 42],
    ["XCIX", 99],
    ["CDXLIV", 444],
    ["MCMXCIV", 1994],
    ["MMXXVI", 2026],
    ["MMMCMXCIX", 3999],
    ["MMMDCCCLXXXVIII", 3888],
  ];

  for (const [roman, expected] of cases) {
    it(`converts ${roman} -> ${expected}`, () => {
      const res = romanToDecimal(roman);
      assert.deepEqual(res, { ok: true, value: expected });
    });
  }

  it("accepts lowercase and surrounding whitespace", () => {
    assert.deepEqual(romanToDecimal("xiv"), { ok: true, value: 14 });
    assert.deepEqual(romanToDecimal("  XIV  "), { ok: true, value: 14 });
    assert.deepEqual(romanToDecimal("\n\tmcmxciv\u00A0"), { ok: true, value: 1994 });
  });
});

describe("romanToDecimal BAD_FORMAT rejections", () => {
  const invalidForms = [
    "IIII",
    "VV",
    "VX",
    "IC",
    "IL",
    "XM",
    "VIIII",
    "IXI",
    "IIV",
    "MMMM",
    "LL",
    "DD",
    "CCCC",
    "XXXX",
    "CMC",
    "XCX",
  ];

  for (const form of invalidForms) {
    it(`rejects non-canonical form "${form}" with BAD_FORMAT`, () => {
      const res = romanToDecimal(form);
      assert.equal(res.ok, false);
      assert.equal(res.code, "BAD_FORMAT");
      assert.ok(res.error.length > 0);
    });
  }
});

describe("romanToDecimal BAD_SYMBOL rejections", () => {
  it("reports offending ASCII symbol and 1-based position", () => {
    const cases = [
      ["ABC", "A", 1],
      ["XIZ", "Z", 3],
      ["X1V", "1", 2],
      ["XI-V", "-", 3],
    ];

    for (const [input, sym, pos] of cases) {
      const res = romanToDecimal(input);
      assert.equal(res.ok, false);
      assert.equal(res.code, "BAD_SYMBOL");
      assert.ok(res.error.includes(`"${sym}"`), `Expected "${sym}" in: ${res.error}`);
      assert.ok(res.error.includes(`position ${pos}`), `Expected position ${pos} in: ${res.error}`);
    }
  });

  it("rejects Unicode lookalikes and emoji with code point", () => {
    const cyrillic = romanToDecimal("Х"); // Cyrillic Kha U+0425
    assert.equal(cyrillic.ok, false);
    assert.equal(cyrillic.code, "BAD_SYMBOL");
    assert.ok(cyrillic.error.includes("U+0425"));

    const unicodeRoman = romanToDecimal("Ⅻ"); // Roman Numeral Twelve U+216B
    assert.equal(unicodeRoman.ok, false);
    assert.equal(unicodeRoman.code, "BAD_SYMBOL");
    assert.ok(unicodeRoman.error.includes("U+216B"));

    const emoji = romanToDecimal("X😀V");
    assert.equal(emoji.ok, false);
    assert.equal(emoji.code, "BAD_SYMBOL");
    assert.ok(emoji.error.includes("U+1F600"));
    assert.ok(emoji.error.includes("position 2"));
  });
});

describe("romanToDecimal MULTIPLE, EMPTY, and TOO_LONG", () => {
  it("rejects multiple tokens with MULTIPLE", () => {
    for (const input of ["XIV XX", "X I", "I\nV"]) {
      const res = romanToDecimal(input);
      assert.equal(res.ok, false);
      assert.equal(res.code, "MULTIPLE");
    }
  });

  it("rejects empty and non-string inputs with EMPTY", () => {
    for (const input of ["", "   ", "\t\n", null, undefined, 42, {}, []]) {
      const res = romanToDecimal(input);
      assert.equal(res.ok, false);
      assert.equal(res.code, "EMPTY");
    }
  });

  it("rejects 1000-character string quickly with TOO_LONG", () => {
    const huge = "M".repeat(1000);
    const start = performance.now();
    const res = romanToDecimal(huge);
    const elapsedMs = performance.now() - start;

    assert.equal(res.ok, false);
    assert.equal(res.code, "TOO_LONG");
    assert.ok(elapsedMs < 50, `Expected fast rejection, took ${elapsedMs}ms`);
  });
});

describe("decimalToRoman", () => {
  it("converts valid numbers and strings", () => {
    assert.deepEqual(decimalToRoman(1), { ok: true, value: "I" });
    assert.deepEqual(decimalToRoman(3999), { ok: true, value: "MMMCMXCIX" });
    assert.deepEqual(decimalToRoman("007"), { ok: true, value: "VII" });
    assert.deepEqual(decimalToRoman("  42  "), { ok: true, value: "XLII" });
  });

  it("rejects zero, out-of-range, negative, decimal, and non-digit inputs", () => {
    assert.equal(decimalToRoman(0).code, "ZERO");
    assert.equal(decimalToRoman("000").code, "ZERO");
    assert.equal(decimalToRoman(4000).code, "OUT_OF_RANGE");
    assert.equal(decimalToRoman("9".repeat(50)).code, "OUT_OF_RANGE");
    assert.equal(decimalToRoman(-5).code, "NEGATIVE");
    assert.equal(decimalToRoman("-5").code, "NEGATIVE");
    assert.equal(decimalToRoman(3.5).code, "NOT_INTEGER");
    assert.equal(decimalToRoman("3.5").code, "NOT_INTEGER");
    assert.equal(decimalToRoman("1e3").code, "BAD_DIGITS");
    assert.equal(decimalToRoman("0x10").code, "BAD_DIGITS");
    assert.equal(decimalToRoman("abc").code, "BAD_DIGITS");
    assert.equal(decimalToRoman("1,000").code, "BAD_DIGITS");
    assert.equal(decimalToRoman("+5").code, "BAD_DIGITS");
    assert.equal(decimalToRoman("").code, "EMPTY");
    assert.equal(decimalToRoman(NaN).code, "BAD_DIGITS");
  });
});

describe("detectDirection", () => {
  it("detects digits, letters, mixed, and empty", () => {
    assert.equal(detectDirection("2026").direction, "decimal");
    assert.equal(detectDirection("  007 ").direction, "decimal");
    assert.equal(detectDirection("MCMXCIV").direction, "roman");
    assert.equal(detectDirection("xiv").direction, "roman");
    assert.equal(detectDirection("X1V").direction, "unknown");
    assert.equal(detectDirection("").direction, "unknown");
    assert.equal(detectDirection(null).direction, "unknown");
  });
});

describe("fuzz safety (never outputs NaN, undefined, or null as text)", () => {
  it("never leaks NaN, undefined, or null in value or error", () => {
    const fuzzInputs = [
      "",
      " ",
      null,
      undefined,
      NaN,
      Infinity,
      -Infinity,
      0,
      -1,
      4000,
      3.14,
      {},
      [],
      true,
      false,
      "null",
      "undefined",
      "NaN",
      "XIV",
      "IIII",
      "Х",
      "Ⅻ",
      "123abc",
      "M".repeat(200),
      "9".repeat(200),
      "!@#$%^&*()",
    ];

    for (const item of fuzzInputs) {
      for (const fn of [romanToDecimal, decimalToRoman]) {
        const res = fn(item);
        const text = res.ok ? String(res.value) : String(res.error);
        assert.ok(!/\b(NaN|undefined|null)\b/.test(text), `Leaked forbidden token in: ${text}`);
      }
    }
  });
});
