const REDACTED = "[redacted]";
const MAX_DEPTH = 6;
const MAX_TEXT_LENGTH = 20_000;

const SENSITIVE_WORDS =
  "password|secret|token|cookie|authorization|hmac|signature|api[-_]?key|dsn";
const SENSITIVE_KEY = new RegExp(
  `${SENSITIVE_WORDS}|databaseurl|directurl|connectionstring`,
);
const SENSITIVE_KEYS = new Set(["body", "rawbody", "payload"]);

const URL_CREDENTIALS =
  /(\b[a-z][a-z0-9+.-]*:\/\/)(?:[^\s/:@]*:[^\s"'`]*|[^\s/@]+)@/gi;
const AUTH_SCHEME = /\b(bearer|basic)\s+[\w.~+/=-]+/gi;
const SHOPIFY_TOKEN = /\bshp[a-z]{2}_\w+/gi;
const HEADER_LINE =
  /\b((?:set-)?cookie|authorization)([ \t]*[:=][ \t]*)(?![\s"'\\])[^\r\n]+/gi;

// The lookaheads read each name once, which keeps the match time linear.
const SENSITIVE_NAME = String.raw`(?<![\w.-])(?=[\w.-]*(?:${SENSITIVE_WORDS}))(?=([\w.-]+))\1`;
const SOURCE_LOCATION = String.raw`[\w.-]*\.[cm]?[jt]sx?:`;

// The quote may be escaped, because JSON is often logged inside a JSON string.
// A value without a closing quote is hidden up to the end of the text.
const QUOTED_VALUE = new RegExp(
  String.raw`${SENSITIVE_NAME}(\\*["']?\s*[:=]\s*)(\\*["'])[\s\S]*?(?:(?<!\\)\3|$)`,
  "gi",
);
const PLAIN_VALUE = new RegExp(
  String.raw`(?<![\w.-])(?!${SOURCE_LOCATION})${SENSITIVE_NAME}(\\*["']?[ \t]*[:=][ \t]*)(?!\\*["'])[^\s&;]+`,
  "gi",
);

const SENSITIVE_TEXT: [RegExp, string][] = [
  [URL_CREDENTIALS, `$1${REDACTED}@`],
  [AUTH_SCHEME, `$1 ${REDACTED}`],
  [SHOPIFY_TOKEN, REDACTED],
  [QUOTED_VALUE, `$1$2$3${REDACTED}$3`],
  [HEADER_LINE, `$1$2${REDACTED}`],
  [PLAIN_VALUE, `$1$2${REDACTED}`],
];

export function redactText(text: string) {
  return SENSITIVE_TEXT.reduce(
    (result, [pattern, replacement]) => result.replace(pattern, replacement),
    text.slice(0, MAX_TEXT_LENGTH),
  );
}

export function redact(value: unknown): unknown {
  return redactValue(value, []);
}

function redactValue(value: unknown, ancestors: object[]): unknown {
  if (typeof value === "string") return redactText(value);
  if (typeof value === "bigint") return value.toString();
  if (typeof value !== "object" || value === null) return value;
  if (value instanceof Date) return value;
  if (ancestors.includes(value)) return "[circular]";
  if (ancestors.length >= MAX_DEPTH) return "[truncated]";

  const path = [...ancestors, value];

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, path));
  }

  return Object.fromEntries(
    entriesOf(value).map(([key, item]) => [
      key,
      isSensitiveKey(key) ? REDACTED : redactValue(item, path),
    ]),
  );
}

function entriesOf(value: object): [string, unknown][] {
  if (value instanceof Error) {
    const { name, message, stack, cause } = value;
    return Object.entries({ ...value, name, message, stack, cause });
  }
  if (value instanceof Headers || value instanceof Map) {
    return [...value].map(([key, item]) => [String(key), item]);
  }
  return Object.entries(value);
}

function isSensitiveKey(key: string) {
  const normalised = key.toLowerCase().replace(/[^a-z0-9]/g, "");
  return SENSITIVE_KEY.test(normalised) || SENSITIVE_KEYS.has(normalised);
}
