/*
 * roman.js — Pure Roman ↔ Decimal conversion and validation logic.
 *
 * No DOM access here. Exposes `window.RomanConverter` in browsers and
 * `module.exports` in Node.js so the exact same code runs in `index.html`
 * and `tests/roman.test.js` without any build step.
 */
(function (root) {
  "use strict";

  // ---------------------------------------------------------------------------
  // Single source of truth for symbols, limits, and error messages.
  // Building the allowed-character regex, symbol list, and greedy conversion
  // table from ROMAN_VALUES keeps validation and conversion guaranteed in sync.
  // ---------------------------------------------------------------------------
  const ROMAN_VALUES = Object.freeze({
    I: 1,
    V: 5,
    X: 10,
    L: 50,
    C: 100,
    D: 500,
    M: 1000,
  });

  const ROMAN_SYMBOLS = Object.freeze(Object.keys(ROMAN_VALUES));
  const SYMBOL_LIST_TEXT = ROMAN_SYMBOLS.join(", ");

  const MIN_VALUE = 1;
  const MAX_VALUE = 3999;

  // Longest valid canonical numeral in [1, 3999] is MMMDCCCLXXXVIII (3888) = 15 chars.
  // Checking length before regex prevents unnecessary work on huge inputs.
  const MAX_ROMAN_LENGTH = 15;

  // Built from ROMAN_SYMBOLS so there is a single source of truth for valid letters.
  const ALLOWED_SYMBOL_SET = new Set(ROMAN_SYMBOLS);

  // Strict canonical Roman numeral regex, built from place-value groups:
  //   ^                                  Start of string (anchored)
  //   M{0,3}                             Thousands: 0..3000 (M, MM, MMM)
  //   (CM|CD|D?C{0,3})                   Hundreds:  900 (CM), 400 (CD), or 0..300 / 500..800
  //   (XC|XL|L?X{0,3})                   Tens:      90 (XC), 40 (XL), or 0..30 / 50..80
  //   (IX|IV|V?I{0,3})                   Ones:      9 (IX), 4 (IV), or 0..3 / 5..8
  //   $                                  End of string (anchored)
  const THOUSANDS_PATTERN = "M{0,3}";
  const HUNDREDS_PATTERN = "(CM|CD|D?C{0,3})";
  const TENS_PATTERN = "(XC|XL|L?X{0,3})";
  const ONES_PATTERN = "(IX|IV|V?I{0,3})";
  const STRICT_ROMAN_REGEX = new RegExp(
    `^${THOUSANDS_PATTERN}${HUNDREDS_PATTERN}${TENS_PATTERN}${ONES_PATTERN}$`
  );

  // Canonical subtractive pairs, derived alongside ROMAN_VALUES for decimal -> Roman.
  // Ordered descending so a greedy scan always picks the largest valid token.
  const DECIMAL_TO_ROMAN_TABLE = Object.freeze([
    { value: ROMAN_VALUES.M, symbol: "M" },
    { value: ROMAN_VALUES.M - ROMAN_VALUES.C, symbol: "CM" },
    { value: ROMAN_VALUES.D, symbol: "D" },
    { value: ROMAN_VALUES.D - ROMAN_VALUES.C, symbol: "CD" },
    { value: ROMAN_VALUES.C, symbol: "C" },
    { value: ROMAN_VALUES.C - ROMAN_VALUES.X, symbol: "XC" },
    { value: ROMAN_VALUES.L, symbol: "L" },
    { value: ROMAN_VALUES.L - ROMAN_VALUES.X, symbol: "XL" },
    { value: ROMAN_VALUES.X, symbol: "X" },
    { value: ROMAN_VALUES.X - ROMAN_VALUES.I, symbol: "IX" },
    { value: ROMAN_VALUES.V, symbol: "V" },
    { value: ROMAN_VALUES.V - ROMAN_VALUES.I, symbol: "IV" },
    { value: ROMAN_VALUES.I, symbol: "I" },
  ]);

  // Valid subtractive pairs in standard (canonical) Roman numerals:
  // Only powers of 10 (I, X, C) may be subtracted, and only from the next two
  // higher symbols (I before V/X, X before L/C, C before D/M).
  // V, L, and D are never subtracted because 2*V = X, 2*L = C, 2*D = M.
  const VALID_SUBTRACTIVE_PAIRS = new Set(["IV", "IX", "XL", "XC", "CD", "CM"]);

  // Canonical-form shortcuts for common additive mistakes.
  const REPEAT_FIXES = Object.freeze({
    IIII: "Write 4 as IV",
    XXXX: "Write 40 as XL",
    CCCC: "Write 400 as CD",
    MMMM: "Maximum is 3999 (MMMCMXCIX)",
    VIIII: "Write 9 as IX",
    LXXXX: "Write 90 as XC",
    DCCCC: "Write 900 as CM",
  });

  const MESSAGES = Object.freeze({
    EMPTY_ROMAN: "Enter a Roman numeral",
    MULTIPLE_TOKENS: "Enter one Roman numeral only, without spaces",
    TOO_LONG: `Roman numeral is too long (maximum ${MAX_ROMAN_LENGTH} characters; largest valid numeral is MMMDCCCLXXXVIII).`,
    EMPTY_DECIMAL: `Enter a whole number between ${MIN_VALUE} and ${MAX_VALUE}`,
    WHOLE_NUMBERS_ONLY: "Whole numbers only",
    NO_NEGATIVE: "Negative numbers have no Roman form",
    DIGITS_ONLY: "Use digits only",
    NO_ZERO: "Roman numerals have no zero",
    OVER_MAX: `Maximum is ${MAX_VALUE} (larger numbers need overlines, not supported)`,
    DETECT_EMPTY: "Enter a Roman numeral (I–M) or a whole number (1–3999).",
    DETECT_MIXED:
      "Cannot mix digits and letters. Use digits (0–9) for decimal or letters (I, V, X, L, C, D, M) for Roman numerals.",
  });

  const DIGITS_ONLY_REGEX = /^[0-9]+$/;
  const ASCII_LETTERS_REGEX = /^[A-Za-z]+$/;
  const NEGATIVE_NUMBER_REGEX = /^-[0-9]+(\.[0-9]+)?$/;
  const DECIMAL_POINT_REGEX = /^[0-9]+\.[0-9]+$/;

  /**
   * Formats a non-ASCII character's Unicode code point as U+XXXX.
   * @param {string} ch
   * @returns {string}
   */
  function formatCodePoint(ch) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) {
      return "";
    }
    return `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
  }

  /**
   * Explains why a string made solely of valid Roman symbols failed the
   * canonical structure regex.
   * @param {string} normalized Uppercase, whitespace-free string of I/V/X/L/C/D/M.
   * @returns {string}
   */
  function explainBadFormat(normalized) {
    // 1. Check for known additive forms like IIII or VIIII first for a crisp hint.
    for (const [pattern, hint] of Object.entries(REPEAT_FIXES)) {
      if (normalized.includes(pattern)) {
        return `"${normalized}" is not a standard numeral. ${hint}.`;
      }
    }

    // 2. More than 3 consecutive repeats of I, X, C, or M.
    const quadMatch = normalized.match(/([IXCM])\1{3,}/);
    if (quadMatch) {
      return `"${normalized}" repeats ${quadMatch[1]} more than 3 times. Use standard subtractive form instead.`;
    }

    // 3. Repeated V, L, or D (these 5-based symbols never repeat; VV = X, LL = C, DD = M).
    const fiveRepeatMatch = normalized.match(/([VLD])\1+/);
    if (fiveRepeatMatch) {
      const sym = fiveRepeatMatch[1];
      return `"${normalized}" repeats ${sym}. Symbols V, L, and D can only appear once.`;
    }

    // 4. Invalid subtractive pair (a smaller symbol immediately before a larger one).
    for (let i = 0; i < normalized.length - 1; i++) {
      const left = normalized[i];
      const right = normalized[i + 1];
      if (ROMAN_VALUES[left] < ROMAN_VALUES[right]) {
        const pair = left + right;
        if (!VALID_SUBTRACTIVE_PAIRS.has(pair)) {
          return `"${normalized}" uses invalid subtractive pair "${pair}". Only IV, IX, XL, XC, CD, and CM are valid.`;
        }
      }
    }

    // 5. Fallback for non-monotonic or double-subtractive forms like IXI, IIV, CMC, XCX.
    return `"${normalized}" is not in standard Roman numeral order. Use canonical subtractive form (e.g., XIV, MCMXCIV).`;
  }

  /**
   * Validates a Roman numeral input according to the strict validation order:
   *   1. Type & non-empty (`EMPTY`)
   *   2. Single token without inner whitespace (`MULTIPLE`)
   *   3. Allowed symbols IVXLCDM only (`BAD_SYMBOL`, with char & position)
   *   4. Max length guard (`TOO_LONG`)
   *   5. Canonical structure regex (`BAD_FORMAT`)
   *
   * @param {unknown} text
   * @returns {{ ok: true, normalized: string } | { ok: false, error: string, code: string }}
   */
  function validateRoman(text) {
    if (typeof text !== "string") {
      return { ok: false, error: MESSAGES.EMPTY_ROMAN, code: "EMPTY" };
    }

    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return { ok: false, error: MESSAGES.EMPTY_ROMAN, code: "EMPTY" };
    }

    const normalized = trimmed.toUpperCase();

    // Inner whitespace (including spaces, tabs, newlines, NBSP) indicates multiple tokens.
    if (/\s/.test(normalized)) {
      return { ok: false, error: MESSAGES.MULTIPLE_TOKENS, code: "MULTIPLE" };
    }

    // Iterate by Unicode code point (Array.from) so surrogate-pair emojis count as 1 symbol.
    const chars = Array.from(normalized);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (!ALLOWED_SYMBOL_SET.has(ch)) {
        const cp = ch.codePointAt(0);
        const codePointInfo = cp > 0x7f ? ` (${formatCodePoint(ch)})` : "";
        return {
          ok: false,
          error: `Invalid symbol "${ch}"${codePointInfo} at position ${i + 1}. Use only ${SYMBOL_LIST_TEXT}.`,
          code: "BAD_SYMBOL",
        };
      }
    }

    if (normalized.length > MAX_ROMAN_LENGTH) {
      return { ok: false, error: MESSAGES.TOO_LONG, code: "TOO_LONG" };
    }

    if (!STRICT_ROMAN_REGEX.test(normalized)) {
      return {
        ok: false,
        error: explainBadFormat(normalized),
        code: "BAD_FORMAT",
      };
    }

    return { ok: true, normalized };
  }

  /**
   * Converts a validated Roman numeral string to its decimal integer value.
   *
   * Why right-to-left:
   * Scanning from right to left lets us track the largest/previous symbol seen
   * on the right (`prevValue`). Whenever the current symbol is smaller than
   * `prevValue` (such as I before V in IV, or C before M in CM), it is a
   * subtractive prefix and we subtract its value; otherwise we add it.
   *
   * @param {unknown} text
   * @returns {{ ok: true, value: number } | { ok: false, error: string, code: string }}
   */
  function romanToDecimal(text) {
    const validation = validateRoman(text);
    if (!validation.ok) {
      return validation;
    }

    const { normalized } = validation;
    let total = 0;
    let prevValue = 0;

    for (let i = normalized.length - 1; i >= 0; i--) {
      const currentValue = ROMAN_VALUES[normalized[i]];
      if (currentValue < prevValue) {
        total -= currentValue;
      } else {
        total += currentValue;
      }
      prevValue = currentValue;
    }

    return { ok: true, value: total };
  }

  /**
   * Converts a decimal integer (number or numeric string, 1..3999) to canonical
   * Roman numeral form using a greedy descending table.
   *
   * @param {unknown} input
   * @returns {{ ok: true, value: string } | { ok: false, error: string, code: string }}
   */
  function decimalToRoman(input) {
    let num;

    if (typeof input === "number") {
      if (!Number.isFinite(input)) {
        return { ok: false, error: MESSAGES.DIGITS_ONLY, code: "BAD_DIGITS" };
      }
      if (input < 0) {
        return { ok: false, error: MESSAGES.NO_NEGATIVE, code: "NEGATIVE" };
      }
      if (!Number.isInteger(input)) {
        return { ok: false, error: MESSAGES.WHOLE_NUMBERS_ONLY, code: "NOT_INTEGER" };
      }
      num = input;
    } else if (typeof input === "string") {
      const trimmed = input.trim();
      if (trimmed.length === 0) {
        return { ok: false, error: MESSAGES.EMPTY_DECIMAL, code: "EMPTY" };
      }
      if (!DIGITS_ONLY_REGEX.test(trimmed)) {
        if (NEGATIVE_NUMBER_REGEX.test(trimmed)) {
          return { ok: false, error: MESSAGES.NO_NEGATIVE, code: "NEGATIVE" };
        }
        if (DECIMAL_POINT_REGEX.test(trimmed)) {
          return { ok: false, error: MESSAGES.WHOLE_NUMBERS_ONLY, code: "NOT_INTEGER" };
        }
        return { ok: false, error: MESSAGES.DIGITS_ONLY, code: "BAD_DIGITS" };
      }

      // Guard against huge digit strings overflowing Number precision.
      const stripped = trimmed.replace(/^0+/, "");
      if (stripped.length === 0) {
        num = 0;
      } else if (stripped.length > 4) {
        return { ok: false, error: MESSAGES.OVER_MAX, code: "OUT_OF_RANGE" };
      } else {
        num = Number(stripped);
      }
    } else {
      return { ok: false, error: MESSAGES.EMPTY_DECIMAL, code: "EMPTY" };
    }

    if (num === 0) {
      return { ok: false, error: MESSAGES.NO_ZERO, code: "ZERO" };
    }
    if (num > MAX_VALUE) {
      return { ok: false, error: MESSAGES.OVER_MAX, code: "OUT_OF_RANGE" };
    }

    let remaining = num;
    let roman = "";

    for (let i = 0; i < DECIMAL_TO_ROMAN_TABLE.length; i++) {
      const entry = DECIMAL_TO_ROMAN_TABLE[i];
      while (remaining >= entry.value) {
        roman += entry.symbol;
        remaining -= entry.value;
      }
    }

    return { ok: true, value: roman };
  }

  /**
   * Detects the likely conversion direction from raw input text.
   *
   * @param {unknown} text
   * @returns {{ direction: "roman" | "decimal" | "unknown", message?: string }}
   */
  function detectDirection(text) {
    if (typeof text !== "string") {
      return { direction: "unknown", message: MESSAGES.DETECT_EMPTY };
    }

    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return { direction: "unknown", message: MESSAGES.DETECT_EMPTY };
    }

    if (DIGITS_ONLY_REGEX.test(trimmed)) {
      return { direction: "decimal" };
    }

    if (ASCII_LETTERS_REGEX.test(trimmed)) {
      return { direction: "roman" };
    }

    return { direction: "unknown", message: MESSAGES.DETECT_MIXED };
  }

  const api = Object.freeze({
    ROMAN_VALUES,
    ROMAN_SYMBOLS,
    DECIMAL_TO_ROMAN_TABLE,
    MIN_VALUE,
    MAX_VALUE,
    MAX_ROMAN_LENGTH,
    STRICT_ROMAN_REGEX,
    romanToDecimal,
    decimalToRoman,
    validateRoman,
    explainBadFormat,
    detectDirection,
  });

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === "object") {
    root.RomanConverter = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
