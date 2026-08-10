/** Pure helpers. Nothing in here touches Express or the database. */

/** MySQL's InnoDB `innodb_ft_min_token_size`. Verified on the clinic server. */
export const FT_MIN_TOKEN_SIZE = 3;

/**
 * Escape the LIKE metacharacters so a user typing "50%" or "a_b" searches for
 * those literal characters instead of turning them into wildcards.
 * Pair with `ESCAPE '\\'` in the SQL.
 */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Build a safe BOOLEAN MODE fulltext query with a trailing wildcard.
 *
 * Every boolean operator (+ - * ~ < > ( ) " @) is stripped rather than escaped:
 * MySQL has no escape syntax for them, and an unbalanced quote or a stray "-"
 * from a hyphenated surname silently inverts the search instead of erroring.
 * Returns null when nothing searchable survives.
 */
export function toFulltextQuery(term: string): string | null {
  const words = term
    .split(/\s+/)
    .map((w) => w.replace(/[+\-*~<>()"@]/g, "").trim())
    .filter((w) => w.length > 0);
  if (words.length === 0) return null;
  // Each word required, last one prefix-matched: "dela buha" -> "+dela +buha*"
  return words
    .map((w, i) => (i === words.length - 1 ? `+${w}*` : `+${w}`))
    .join(" ");
}

/** True when a search term is all digits/phone punctuation. */
export function looksLikePhone(term: string): boolean {
  return /^[\d+\-\s()]+$/.test(term) && /\d/.test(term);
}

/**
 * ORDER BY cannot be parameterised, so the only safe approach is a whitelist.
 * Never interpolate a caller-supplied sort string into SQL.
 */
export function resolveSort<T extends Record<string, string>>(
  allowed: T,
  requested: string | undefined,
  fallback: keyof T,
): string {
  if (requested && Object.prototype.hasOwnProperty.call(allowed, requested)) {
    return allowed[requested] as string;
  }
  return allowed[fallback] as string;
}

export function totalPages(total: number, limit: number): number {
  return limit > 0 ? Math.ceil(total / limit) : 0;
}

/** DECIMAL columns arrive from mysql2 as strings to protect precision. */
export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === "number" ? value : Number.parseFloat(value);
}

const MAGIC: ReadonlyArray<{ mime: AllowedMime; test: (b: Buffer) => boolean }> = [
  {
    mime: "image/jpeg",
    test: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mime: "image/png",
    test: (b) =>
      b.length >= 8 &&
      b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    mime: "image/webp",
    test: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString("latin1") === "RIFF" &&
      b.subarray(8, 12).toString("latin1") === "WEBP",
  },
  {
    mime: "application/pdf",
    test: (b) => b.length >= 5 && b.subarray(0, 5).toString("latin1") === "%PDF-",
  },
];

export const ALLOWED_MIME = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;
export type AllowedMime = (typeof ALLOWED_MIME)[number];

/**
 * Identify an upload from its leading bytes.
 *
 * CLAUDE.md requires the type be enforced on the *sniffed* content type, not
 * the filename or the client-supplied Content-Type — both are attacker
 * controlled. Only four types are accepted, so a small magic-number table is
 * enough and is easier to audit than a general-purpose detector.
 */
export function sniffMimeType(buf: Buffer): AllowedMime | null {
  for (const { mime, test } of MAGIC) {
    if (test(buf)) return mime;
  }
  return null;
}

export function extensionFor(mime: AllowedMime): string {
  switch (mime) {
    case "image/jpeg":
      return ".jpg";
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    case "application/pdf":
      return ".pdf";
  }
}

export function isImage(mime: AllowedMime): boolean {
  return mime !== "application/pdf";
}
