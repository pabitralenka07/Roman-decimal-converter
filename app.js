/*
 * app.js — DOM wiring and UI state management for Roman ↔ Decimal Converter.
 *
 * Uses a single `appState` object as the source of truth and renders all text
 * safely via `textContent` and DOM node creation (never `innerHTML`).
 */
(function () {
  "use strict";

  const {
    ROMAN_VALUES,
    romanToDecimal,
    decimalToRoman,
  } = window.RomanConverter;

  const MODES = Object.freeze({
    ROMAN_TO_DECIMAL: "roman-to-decimal",
    DECIMAL_TO_ROMAN: "decimal-to-roman",
  });

  const DEBOUNCE_DELAY_MS = 150;
  const MAX_HISTORY_ITEMS = 5;

  const EXAMPLES = Object.freeze([
    { roman: "XIV", decimal: "14" },
    { roman: "MCMXCIV", decimal: "1994" },
    { roman: "MMXXVI", decimal: "2026" },
    { roman: "MMMCMXCIX", decimal: "3999" },
  ]);

  const UI_STRINGS = Object.freeze({
    PLACEHOLDER_RESULT: "Result will appear here",
    ROMAN_LABEL: "Roman numeral",
    ROMAN_PLACEHOLDER: "e.g. XIV or MCMXCIV",
    DECIMAL_LABEL: "Decimal number (1–3999)",
    DECIMAL_PLACEHOLDER: "e.g. 14 or 1994",
    OUTPUT_DECIMAL_LABEL: "Decimal value",
    OUTPUT_ROMAN_LABEL: "Roman numeral",
    COPIED: "Copied to clipboard.",
    COPY_FALLBACK: "Clipboard unavailable here. Select the result and press Ctrl/Cmd+C.",
    CLEARED_FOR_DECIMAL: "Input cleared: not a valid whole number (1–3999) for Decimal → Roman.",
    CLEARED_FOR_ROMAN: "Input cleared: not a valid Roman numeral for Roman → Decimal.",
  });

  // Single source of truth for UI state.
  const appState = {
    mode: MODES.ROMAN_TO_DECIMAL,
    input: "",
    result: null,
    error: null,
    autoConvert: true,
    history: [],
  };

  let debounceTimerId = null;

  // DOM references
  const form = document.getElementById("converter-form");
  const directionRadios = form.querySelectorAll('input[name="direction"]');
  const inputLabel = document.getElementById("input-label");
  const inputEl = document.getElementById("converter-input");
  const errorBox = document.getElementById("input-error");
  const errorText = document.getElementById("error-text");
  const modeNotice = document.getElementById("mode-notice");
  const autoConvertCheckbox = document.getElementById("auto-convert-checkbox");
  const outputLabel = document.getElementById("output-label");
  const outputEl = document.getElementById("converter-output");
  const successBadge = document.getElementById("success-badge");
  const copyBtn = document.getElementById("copy-btn");
  const swapBtn = document.getElementById("swap-btn");
  const copyFeedback = document.getElementById("copy-feedback");
  const examplesList = document.getElementById("examples-list");
  const symbolTableBody = document.getElementById("symbol-table-body");
  const historyList = document.getElementById("history-list");
  const historyEmpty = document.getElementById("history-empty");
  const clearHistoryBtn = document.getElementById("clear-history-btn");

  /**
   * Cancels any pending debounced conversion.
   */
  function clearPendingDebounce() {
    if (debounceTimerId !== null) {
      window.clearTimeout(debounceTimerId);
      debounceTimerId = null;
    }
  }

  /**
   * Runs the pure converter function for the given mode and raw input.
   * @param {string} mode
   * @param {string} rawInput
   * @returns {{ ok: true, value: number | string } | { ok: false, error: string, code: string }}
   */
  function runConversion(mode, rawInput) {
    if (mode === MODES.DECIMAL_TO_ROMAN) {
      return decimalToRoman(rawInput);
    }
    return romanToDecimal(rawInput);
  }

  /**
   * Renders a successful conversion result (or clears to placeholder when null).
   * @param {number | string | null} value
   */
  function renderResult(value) {
    appState.result = value;
    copyFeedback.textContent = "";

    // Clear previous output nodes without touching innerHTML.
    while (outputEl.firstChild) {
      outputEl.removeChild(outputEl.firstChild);
    }

    if (value === null || value === undefined) {
      const placeholder = document.createElement("span");
      placeholder.className = "output-placeholder";
      placeholder.textContent = UI_STRINGS.PLACEHOLDER_RESULT;
      outputEl.appendChild(placeholder);
      outputEl.classList.remove("is-roman");
      successBadge.hidden = true;
      copyBtn.disabled = true;
      swapBtn.disabled = true;
      return;
    }

    outputEl.textContent = String(value);
    outputEl.classList.toggle("is-roman", appState.mode === MODES.DECIMAL_TO_ROMAN);
    successBadge.hidden = false;
    copyBtn.disabled = false;
    swapBtn.disabled = false;
  }

  /**
   * Renders or clears the input error banner.
   * Uses `role="alert"` only on explicit Convert; uses `aria-live="polite"` in auto mode.
   *
   * @param {string | null} message
   * @param {boolean} isExplicit
   */
  function renderError(message, isExplicit) {
    appState.error = message;

    if (!message) {
      errorText.textContent = "";
      errorBox.hidden = true;
      errorBox.removeAttribute("role");
      errorBox.setAttribute("aria-live", "polite");
      inputEl.removeAttribute("aria-invalid");
      return;
    }

    if (isExplicit) {
      errorBox.removeAttribute("aria-live");
      errorBox.setAttribute("role", "alert");
    } else {
      errorBox.removeAttribute("role");
      errorBox.setAttribute("aria-live", "polite");
    }

    errorText.textContent = message;
    errorBox.hidden = false;
    inputEl.setAttribute("aria-invalid", "true");
  }

  /**
   * Adds a successful conversion to the in-memory history (max 5, newest first).
   * @param {string} mode
   * @param {string} rawInput
   * @param {number | string} resultValue
   */
  function addHistoryEntry(mode, rawInput, resultValue) {
    const normalizedInput =
      mode === MODES.ROMAN_TO_DECIMAL
        ? rawInput.trim().toUpperCase()
        : String(Number(rawInput.trim()));

    const top = appState.history[0];
    if (
      top &&
      top.mode === mode &&
      top.input === normalizedInput &&
      String(top.output) === String(resultValue)
    ) {
      return;
    }

    appState.history.unshift({
      mode,
      input: normalizedInput,
      output: String(resultValue),
    });

    if (appState.history.length > MAX_HISTORY_ITEMS) {
      appState.history.length = MAX_HISTORY_ITEMS;
    }

    renderHistory();
  }

  /**
   * Renders the recent conversions list from `appState.history`.
   */
  function renderHistory() {
    while (historyList.firstChild) {
      historyList.removeChild(historyList.firstChild);
    }

    const hasItems = appState.history.length > 0;
    historyEmpty.hidden = hasItems;
    historyList.hidden = !hasItems;
    clearHistoryBtn.disabled = !hasItems;

    for (const entry of appState.history) {
      const li = document.createElement("li");
      li.className = "history-item";

      const leftSpan = document.createElement("span");
      leftSpan.textContent = entry.input;
      if (entry.mode === MODES.ROMAN_TO_DECIMAL) {
        leftSpan.className = "history-roman";
      }

      const arrowSpan = document.createElement("span");
      arrowSpan.setAttribute("aria-hidden", "true");
      arrowSpan.textContent = "→";

      const rightSpan = document.createElement("span");
      rightSpan.textContent = entry.output;
      if (entry.mode === MODES.DECIMAL_TO_ROMAN) {
        rightSpan.className = "history-roman";
      }

      li.appendChild(leftSpan);
      li.appendChild(arrowSpan);
      li.appendChild(rightSpan);
      historyList.appendChild(li);
    }
  }

  /**
   * Converts the current input and updates UI state.
   * @param {{ explicit?: boolean, suppressEmptyError?: boolean }} [options]
   */
  function convert(options) {
    const opts = options || {};
    const isExplicit = Boolean(opts.explicit);
    const suppressEmptyError = Boolean(opts.suppressEmptyError);

    const raw = inputEl.value;
    appState.input = raw;
    modeNotice.hidden = true;
    modeNotice.textContent = "";

    if (suppressEmptyError && raw.trim().length === 0) {
      renderError(null, false);
      renderResult(null);
      return;
    }

    const outcome = runConversion(appState.mode, raw);
    if (outcome.ok) {
      renderError(null, false);
      renderResult(outcome.value);
      addHistoryEntry(appState.mode, raw, outcome.value);
    } else {
      renderResult(null);
      renderError(outcome.error, isExplicit);
    }
  }

  /**
   * Renders the example buttons for the active mode.
   */
  function renderExamples() {
    while (examplesList.firstChild) {
      examplesList.removeChild(examplesList.firstChild);
    }

    const isRomanMode = appState.mode === MODES.ROMAN_TO_DECIMAL;
    for (const ex of EXAMPLES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = isRomanMode
        ? "btn btn-secondary example-btn is-roman"
        : "btn btn-secondary example-btn";
      const val = isRomanMode ? ex.roman : ex.decimal;
      btn.textContent = val;
      btn.dataset.exampleValue = val;
      examplesList.appendChild(btn);
    }
  }

  /**
   * Populates the Roman symbol reference table from `ROMAN_VALUES`.
   */
  function renderSymbolTable() {
    while (symbolTableBody.firstChild) {
      symbolTableBody.removeChild(symbolTableBody.firstChild);
    }

    for (const [symbol, value] of Object.entries(ROMAN_VALUES)) {
      const tr = document.createElement("tr");

      const symCell = document.createElement("td");
      symCell.className = "symbol-cell";
      symCell.textContent = symbol;

      const valCell = document.createElement("td");
      valCell.textContent = String(value);

      tr.appendChild(symCell);
      tr.appendChild(valCell);
      symbolTableBody.appendChild(tr);
    }
  }

  /**
   * Updates the conversion mode, adjusts input attributes, clears output/errors,
   * and preserves the input only if it is valid for the new mode.
   *
   * @param {string} nextMode
   * @param {{ keepInputValue?: string }} [options]
   */
  function setMode(nextMode, options) {
    const opts = options || {};
    clearPendingDebounce();

    appState.mode = nextMode;
    const isRomanMode = nextMode === MODES.ROMAN_TO_DECIMAL;

    for (const radio of directionRadios) {
      radio.checked = radio.value === nextMode;
    }

    inputLabel.textContent = isRomanMode
      ? UI_STRINGS.ROMAN_LABEL
      : UI_STRINGS.DECIMAL_LABEL;
    inputEl.placeholder = isRomanMode
      ? UI_STRINGS.ROMAN_PLACEHOLDER
      : UI_STRINGS.DECIMAL_PLACEHOLDER;
    outputLabel.textContent = isRomanMode
      ? UI_STRINGS.OUTPUT_DECIMAL_LABEL
      : UI_STRINGS.OUTPUT_ROMAN_LABEL;

    inputEl.classList.toggle("is-roman", isRomanMode);

    if (isRomanMode) {
      inputEl.setAttribute("autocapitalize", "characters");
      inputEl.setAttribute("spellcheck", "false");
      inputEl.removeAttribute("inputmode");
    } else {
      inputEl.removeAttribute("autocapitalize");
      inputEl.removeAttribute("spellcheck");
      inputEl.setAttribute("inputmode", "numeric");
    }

    renderError(null, false);
    renderResult(null);
    renderExamples();

    if (typeof opts.keepInputValue === "string") {
      inputEl.value = opts.keepInputValue;
      appState.input = opts.keepInputValue;
      modeNotice.hidden = true;
      modeNotice.textContent = "";
      return;
    }

    const currentRaw = inputEl.value;
    if (currentRaw.trim().length > 0) {
      const check = runConversion(nextMode, currentRaw);
      if (check.ok) {
        modeNotice.hidden = true;
        modeNotice.textContent = "";
        if (appState.autoConvert) {
          convert({ explicit: false, suppressEmptyError: true });
        }
      } else {
        inputEl.value = "";
        appState.input = "";
        modeNotice.textContent = isRomanMode
          ? UI_STRINGS.CLEARED_FOR_ROMAN
          : UI_STRINGS.CLEARED_FOR_DECIMAL;
        modeNotice.hidden = false;
      }
    } else {
      modeNotice.hidden = true;
      modeNotice.textContent = "";
    }
  }

  /**
   * Copies the current result to the clipboard with a graceful fallback message.
   */
  async function handleCopy() {
    if (appState.result === null) {
      return;
    }
    const textToCopy = String(appState.result);

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(textToCopy);
        copyFeedback.textContent = UI_STRINGS.COPIED;
        return;
      } catch (_err) {
        // Fall through to graceful fallback message.
      }
    }

    copyFeedback.textContent = UI_STRINGS.COPY_FALLBACK;
  }

  /**
   * Moves the current result into the input, flips direction, and converts.
   */
  function handleSwap() {
    if (appState.result === null) {
      return;
    }
    const nextInput = String(appState.result);
    const nextMode =
      appState.mode === MODES.ROMAN_TO_DECIMAL
        ? MODES.DECIMAL_TO_ROMAN
        : MODES.ROMAN_TO_DECIMAL;

    setMode(nextMode, { keepInputValue: nextInput });
    convert({ explicit: true });
    inputEl.focus();
  }

  // ---------------------------------------------------------------------------
  // Event listeners
  // ---------------------------------------------------------------------------
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    clearPendingDebounce();
    convert({ explicit: true });
  });

  inputEl.addEventListener("input", function () {
    appState.input = inputEl.value;
    copyFeedback.textContent = "";
    modeNotice.hidden = true;
    modeNotice.textContent = "";

    // Always clear errors immediately when the user empties the field.
    if (inputEl.value.trim().length === 0) {
      clearPendingDebounce();
      renderError(null, false);
      renderResult(null);
      return;
    }

    if (!appState.autoConvert) {
      // Clear stale error while editing in manual mode until explicit Convert.
      if (appState.error) {
        renderError(null, false);
      }
      return;
    }

    clearPendingDebounce();
    debounceTimerId = window.setTimeout(function () {
      debounceTimerId = null;
      convert({ explicit: false, suppressEmptyError: true });
    }, DEBOUNCE_DELAY_MS);
  });

  inputEl.addEventListener("blur", function () {
    if (!appState.autoConvert) {
      return;
    }
    if (inputEl.value.trim().length === 0) {
      return;
    }
    if (debounceTimerId !== null) {
      clearPendingDebounce();
      convert({ explicit: false, suppressEmptyError: true });
    }
  });

  for (const radio of directionRadios) {
    radio.addEventListener("change", function (event) {
      if (event.target.checked) {
        setMode(event.target.value);
      }
    });
  }

  autoConvertCheckbox.addEventListener("change", function () {
    appState.autoConvert = autoConvertCheckbox.checked;
    if (appState.autoConvert && inputEl.value.trim().length > 0) {
      convert({ explicit: false, suppressEmptyError: true });
    }
  });

  examplesList.addEventListener("click", function (event) {
    const btn = event.target.closest("button[data-example-value]");
    if (!btn) {
      return;
    }
    clearPendingDebounce();
    inputEl.value = btn.dataset.exampleValue;
    convert({ explicit: true });
    inputEl.focus();
  });

  copyBtn.addEventListener("click", handleCopy);
  swapBtn.addEventListener("click", handleSwap);

  clearHistoryBtn.addEventListener("click", function () {
    appState.history = [];
    renderHistory();
  });

  // Initial render
  renderSymbolTable();
  renderExamples();
  renderHistory();
  renderResult(null);
})();
