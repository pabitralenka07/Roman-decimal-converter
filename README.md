# 🏛️ Roman ↔ Decimal Converter

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-brightgreen?style=for-the-badge)
![Tests](https://img.shields.io/badge/Tests-Node%20Built--in-339933?style=for-the-badge&logo=node.js&logoColor=white)

A fast, accessible, **zero-dependency** web application and reusable JavaScript module for bidirectional conversion between **canonical Roman numerals (`I`–`MMMCMXCIX`)** and **whole decimal numbers (`1`–`3999`)**.

Built with pure vanilla HTML, CSS, and JavaScript — no bundler, no framework, and no external packages required.

---

## ✨ Features

- 🔄 **Bidirectional Conversion** — Seamlessly switch between `Roman → Decimal` and `Decimal → Roman`.
- ⚡ **Live Conversion (Debounced)** — Optional *"Convert as I type"* toggle with a `150ms` debounce and immediate flush on blur.
- 🛡️ **Strict Canonical Validation** — Rejects non-standard forms (e.g., `IIII`, `VV`, `IC`, `VIIII`, `IXI`), Unicode lookalikes (e.g., Cyrillic `Х`, `Ⅻ`), emojis, decimals, negatives, zero, and values above `3999`.
- 💡 **Actionable Error Diagnostics** — Reports exact error codes, offending characters, 1-based positions, Unicode code points (`U+XXXX`), and human-friendly hints (e.g., *"Write 4 as IV"*).
- 🔁 **Swap & Flip** — One-click action to move the current result into the input, flip conversion direction, and reconvert.
- 📋 **Copy to Clipboard** — Copies results with the Clipboard API and displays a graceful fallback hint if unavailable.
- 🧪 **Quick Example Chips** — Mode-aware presets (`XIV`, `MCMXCIV`, `MMXXVI`, `MMMCMXCIX` / `14`, `1994`, `2026`, `3999`).
- 📖 **Symbol Reference Table** — Dynamically populated from a single source of truth (`ROMAN_VALUES`).
- 🕘 **Recent Conversions History** — Keeps the 5 most recent valid conversions in memory (newest first) with a Clear button.
- ♿ **Accessibility First** — Semantic HTML (`<fieldset>`, `<output>`), `aria-invalid`, polite live regions (`aria-live="polite"`) while typing, and assertive `role="alert"` on explicit form submission.
- 🔒 **XSS-Safe DOM Rendering** — Updates all UI text via `textContent` and DOM node APIs (never `innerHTML`).
- 🧩 **Dual-Environment Core Module** — `roman.js` works identically in browsers (`window.RomanConverter`) and Node.js (`module.exports`).

---

## 📁 Project Structure

```text
Roman-decimal-converter/
├── index.html          # Semantic, accessible UI layout
├── styles.css          # Modern responsive styling
├── app.js              # DOM wiring, state management & UI interactions
├── roman.js            # Pure conversion & strict validation engine (UMD-style)
└── tests/
    └── roman.test.js   # Exhaustive unit & fuzz tests (node:test)
```

---

## 🚀 Quick Start

### Run in the Browser

No build step or installation needed. Simply clone the repository and open `index.html` in your browser:

```bash
git clone https://github.com/pabitralenka07/Roman-decimal-converter.git
cd Roman-decimal-converter
open index.html        # macOS
# or: start index.html # Windows
# or: xdg-open index.html # Linux
```

*(Optionally, serve it with any static server such as VS Code Live Server or `npx serve .`.)*

---

## 🔌 Module API (`roman.js`)

You can import `roman.js` directly in **Node.js** or access `window.RomanConverter` in the **browser**.

### Node.js Usage

```javascript
const {
  romanToDecimal,
  decimalToRoman,
  validateRoman,
  detectDirection,
} = require("./roman.js");

romanToDecimal("MCMXCIV"); // { ok: true, value: 1994 }
romanToDecimal("IIII");    // { ok: false, error: '"IIII" is not a standard numeral. Write 4 as IV.', code: 'BAD_FORMAT' }

decimalToRoman(2026);      // { ok: true, value: 'MMXXVI' }
decimalToRoman(0);         // { ok: false, error: 'Roman numerals have no zero', code: 'ZERO' }

validateRoman("  xiv  ");  // { ok: true, normalized: 'XIV' }
detectDirection("2026");   // { direction: 'decimal' }
```

### Exported Properties & Functions

| Export | Description |
| :--- | :--- |
| `romanToDecimal(text)` | Validates and converts a Roman numeral string to `{ ok: true, value: number }` or `{ ok: false, error, code }`. |
| `decimalToRoman(input)` | Validates a number or numeric string (`1`–`3999`) and converts it to `{ ok: true, value: string }` or `{ ok: false, error, code }`. |
| `validateRoman(text)` | Checks type, whitespace, allowed symbols (`I, V, X, L, C, D, M`), max length (`15`), and canonical structure. |
| `explainBadFormat(normalized)` | Returns a targeted explanation for why a string of valid Roman symbols is non-canonical. |
| `detectDirection(text)` | Classifies raw input as `"roman"`, `"decimal"`, or `"unknown"`. |
| `ROMAN_VALUES` | Frozen map of base symbols (`I`→`1` … `M`→`1000`). |
| `ROMAN_SYMBOLS` | Frozen array of allowed uppercase symbols. |
| `DECIMAL_TO_ROMAN_TABLE` | Descending greedy token table including subtractive pairs (`CM`, `CD`, `XC`, `XL`, `IX`, `IV`). |
| `MIN_VALUE` / `MAX_VALUE` | Supported numeric bounds (`1` and `3999`). |
| `MAX_ROMAN_LENGTH` | Length guard (`15`, matching `MMMDCCCLXXXVIII`). |
| `STRICT_ROMAN_REGEX` | Anchored place-value regex enforcing canonical form. |

---

## 🛡️ Validation Rules & Error Codes

Roman numeral validation runs in a strict, predictable order so users always get the most helpful message first:

1. **`EMPTY`** — Missing, non-string, or whitespace-only input.
2. **`MULTIPLE`** — Contains inner whitespace (multiple tokens).
3. **`BAD_SYMBOL`** — Contains any character outside `I, V, X, L, C, D, M` (includes 1-based position and Unicode code point for non-ASCII characters).
4. **`TOO_LONG`** — Exceeds 15 characters (fast guard before regex evaluation).
5. **`BAD_FORMAT`** — Violates canonical subtractive rules (e.g., `IIII`, `VIIII`, `VV`, `LL`, `DD`, `IC`, `XM`, `IXI`).

Decimal conversion additionally reports:

| Error Code | Trigger |
| :--- | :--- |
| `EMPTY` | Blank or unsupported input type |
| `NEGATIVE` | Negative integers or decimals |
| `NOT_INTEGER` | Non-whole numbers (e.g., `3.5`) |
| `BAD_DIGITS` | Non-digit characters (e.g., `1e3`, `0x10`, `1,000`, `NaN`) |
| `ZERO` | `0` or `"000"` (Roman numerals have no zero) |
| `OUT_OF_RANGE` | Greater than `3999` (or digit strings longer than 4 digits) |

---

## 🧪 Running Tests

Tests use the **built-in Node.js test runner** (`node:test` + `node:assert/strict`) — zero dev dependencies required:

```bash
node --test tests/roman.test.js
```

**What the test suite covers:**
- 🔁 Complete round-trip verification for **every integer from `1` to `3999`**.
- 🔤 Case-insensitivity and surrounding whitespace normalization.
- 🚫 Canonical format rejections (`BAD_FORMAT`), ASCII/Unicode lookalikes & emoji handling (`BAD_SYMBOL`).
- ⚡ Fast rejection of oversized inputs (`TOO_LONG` guard on 1,000-character strings).
- 🔢 Decimal edge cases (`ZERO`, `OUT_OF_RANGE`, `NEGATIVE`, `NOT_INTEGER`, `BAD_DIGITS`, `EMPTY`).
- 🧭 Direction detection (`detectDirection`).
- 🎲 Fuzz safety ensuring `NaN`, `undefined`, or `null` never leak into output or error text.

---

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!

1. Fork the repository
2. Create a feature branch (`git checkout -b feat/amazing-feature`)
3. Run the test suite (`node --test tests/roman.test.js`)
4. Commit your changes (`git commit -m "feat: add amazing feature"`)
5. Push to the branch (`git push origin feat/amazing-feature`)
6. Open a Pull Request

---

## 👤 Author

**Pabitra Lenka**
- GitHub: [@pabitralenka07](https://github.com/pabitralenka07)

---

⭐ *If you found this project helpful, feel free to give it a star!*
