const GREEK: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "ϑ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  varpi: "ϖ",
  rho: "ρ",
  varrho: "ϱ",
  sigma: "σ",
  varsigma: "ς",
  tau: "τ",
  upsilon: "υ",
  phi: "φ",
  varphi: "ϕ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
};

const SYMBOLS: Record<string, string> = {
  times: "×",
  cdot: "·",
  pm: "±",
  mp: "∓",
  leq: "≤",
  le: "≤",
  geq: "≥",
  ge: "≥",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  sim: "∼",
  infty: "∞",
  ldots: "…",
  cdots: "⋯",
  dots: "…",
  to: "→",
  rightarrow: "→",
  leftarrow: "←",
  langle: "⟨",
  rangle: "⟩",
};

const SUPERSCRIPT: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "+": "⁺",
  "-": "⁻",
  "=": "⁼",
  "(": "⁽",
  ")": "⁾",
  n: "ⁿ",
  i: "ⁱ",
};

const SUBSCRIPT: Record<string, string> = {
  "0": "₀",
  "1": "₁",
  "2": "₂",
  "3": "₃",
  "4": "₄",
  "5": "₅",
  "6": "₆",
  "7": "₇",
  "8": "₈",
  "9": "₉",
  "+": "₊",
  "-": "₋",
  "=": "₌",
  "(": "₍",
  ")": "₎",
  n: "ₙ",
  i: "ᵢ",
  a: "ₐ",
  e: "ₑ",
  o: "ₒ",
  x: "ₓ",
};

const FONT_COMMAND = /\\(?:mathrm|mathbf|textit|texttt|textrm|textbf|text|operatorname|mathsf|emph)\{([^{}]*)\}/g;
const MATH_SPAN = /\$\$([\s\S]+?)\$\$|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g;

/** Build-time title text. `$\mu$-Bench` and `$μ$-Bench` both become μ-Bench. */
export function displayTitle(input: string): string {
  return input.replace(MATH_SPAN, (match, block: string | undefined, paren: string | undefined, inline: string | undefined) => {
    const inner = block ?? paren ?? inline ?? "";
    if (!/\\|[_^]|[^\u0000-\u007f]/.test(inner)) return match;
    return renderTex(inner);
  });
}

function renderTex(source: string): string {
  let text = source.trim();
  text = text.replace(/\\\{/g, "\u0000").replace(/\\\}/g, "\u0001");
  let previous = "";
  while (previous !== text) {
    previous = text;
    text = text.replace(FONT_COMMAND, "$1");
  }
  text = text
    .replace(/\\,/g, "\u2009")
    .replace(/\\[;:]/g, " ")
    .replace(/\\!/g, "")
    .replace(/\\ /g, " ")
    .replace(/\\%/g, "%")
    .replace(/\\&/g, "&")
    .replace(/\\#/g, "#")
    .replace(/\\_/g, "_")
    .replace(/\\\$/g, "$");
  text = text.replace(/\\([A-Za-z]+)/g, (_match, name: string) => GREEK[name] ?? SYMBOLS[name] ?? name);
  text = text.replace(/\^\{([^{}]*)\}|\^(\S)/g, (_match, braced: string | undefined, single: string | undefined) =>
    mapScript(braced ?? single ?? "", SUPERSCRIPT),
  );
  text = text.replace(/_\{([^{}]*)\}|_(\S)/g, (_match, braced: string | undefined, single: string | undefined) =>
    mapScript(braced ?? single ?? "", SUBSCRIPT),
  );
  text = text.replace(/[{}]/g, "");
  text = text.replace(/\u0000/g, "{").replace(/\u0001/g, "}");
  text = text.replace(/~/g, " ");
  return text;
}

function mapScript(value: string, table: Record<string, string>): string {
  return [...value].map((char) => table[char] ?? char).join("");
}
