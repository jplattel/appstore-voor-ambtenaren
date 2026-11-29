/**
 * Session entity table: reversible placeholders for coherent chat.
 *
 * Blanket `[REDACTED]` makes the assistant's replies nonsense. Instead each
 * redacted value gets a stable, typed placeholder (`[GIVEN_NAME_1]`, `[SSN_2]`)
 * that survives across turns: the same raw value always maps to the same token,
 * so the model can reason about "GIVEN_NAME_1" and we {@link rehydrate} the real
 * value back into its reply before display.
 *
 * The map lives only on the client. What leaves the device is placeholdered
 * text; the table never crosses the wire.
 */

import { applyPolicy } from "./policy";
import { KEEP_LABELS, type PiiLabel, type Span } from "./types";

/** Result of scrubbing one message. */
export interface ScrubResult {
  /** Text with PII replaced by placeholders. Safe to send/log. */
  readonly text: string;
  /** Placeholders introduced or reused in this message. */
  readonly placeholders: readonly string[];
}

/**
 * Optional display aliases for placeholder tokens. By default a GIVEN_NAME span
 * becomes `[GIVEN_NAME_1]`; pass `{ GIVEN_NAME: "NAME" }` to get `[NAME_1]` instead.
 * Only the visible token changes — detection and policy are unaffected.
 */
export type PlaceholderAliases = Partial<Record<PiiLabel, string>>;

/** Token shape minted by the table; also the regex used to find them on the
 * way back. Kept in one place so scrub and rehydrate can never disagree. */
export const PLACEHOLDER_PATTERN = /\[[A-Z][A-Z_]*_\d+\]/g;

/**
 * A per-conversation store mapping raw PII values to stable placeholders.
 * Keyed by `label + normalized value` so "John" stays `GIVEN_NAME_1` on every turn
 * and casing/whitespace noise doesn't mint duplicate tokens.
 */
export class SessionEntityTable {
  private readonly forward = new Map<string, string>();
  private readonly reverse = new Map<string, string>();
  private readonly counters = new Map<string, number>();

  constructor(
    private readonly aliases: PlaceholderAliases = {},
    private readonly keepLabels: ReadonlySet<PiiLabel> = KEEP_LABELS,
  ) {}

  /** The visible name used in tokens for a label (alias or the label itself). */
  private displayName(label: PiiLabel): string {
    return this.aliases[label] ?? label;
  }

  /** Get or mint the placeholder for a given label+value. Idempotent. */
  placeholderFor(label: PiiLabel, value: string): string {
    const key = `${label}:${value.toLowerCase().replace(/\s+/g, " ").trim()}`;
    const existing = this.forward.get(key);
    if (existing !== undefined) return existing;
    const name = this.displayName(label);
    const next = (this.counters.get(name) ?? 0) + 1;
    this.counters.set(name, next);
    const token = `[${name}_${next}]`;
    this.forward.set(key, token);
    this.reverse.set(token, value);
    return token;
  }

  /**
   * Replace each redactable span with its placeholder, left to right, so the
   * first value in the text becomes `_1`. Offsets stay valid because the result
   * is built from the original string instead of spliced in place.
   */
  scrub(raw: string, spans: readonly Span[]): ScrubResult {
    const redactable = applyPolicy(spans, this.keepLabels).sort((a, b) => a.start - b.start);
    const placeholders: string[] = [];
    let text = "";
    let cursor = 0;
    for (const span of redactable) {
      const token = this.placeholderFor(span.label, raw.slice(span.start, span.end));
      placeholders.push(token);
      text += `${raw.slice(cursor, span.start)}${token}`;
      cursor = span.end;
    }
    return { text: `${text}${raw.slice(cursor)}`, placeholders };
  }

  /**
   * Restore real values in an assistant reply. Used on the *outbound* response
   * so the user sees "John", not "[NAME_1]". Unknown tokens are left intact.
   */
  rehydrate(text: string): string {
    PLACEHOLDER_PATTERN.lastIndex = 0;
    return text.replace(PLACEHOLDER_PATTERN, (token) => this.reverse.get(token) ?? token);
  }

  /** True if `token` is a placeholder this table can resolve. */
  knows(token: string): boolean {
    return this.reverse.has(token);
  }

  /** How many distinct values the table remembers. */
  get size(): number {
    return this.forward.size;
  }

  /** The whole map, in a shape that survives JSON. Used for a key file. */
  snapshot(): TableSnapshot {
    return {
      forward: [...this.forward.entries()],
      reverse: [...this.reverse.entries()],
      counters: [...this.counters.entries()],
    };
  }

  /**
   * Put a saved map back. Every entry is checked, so a damaged or hand-edited
   * file cannot put a non-string in the table. The old map is replaced whole:
   * a half-restored table would mint duplicate placeholders.
   */
  restore(snapshot: TableSnapshot): void {
    this.forward.clear();
    this.reverse.clear();
    this.counters.clear();
    for (const [key, value] of snapshot.forward) {
      if (typeof key === 'string' && typeof value === 'string') this.forward.set(key, value);
    }
    for (const [token, value] of snapshot.reverse) {
      if (typeof token === 'string' && typeof value === 'string') this.reverse.set(token, value);
    }
    for (const [name, count] of snapshot.counters) {
      if (typeof name === 'string' && typeof count === 'number') this.counters.set(name, count);
    }
  }
}

/** Everything a key file needs to rebuild the table on another visit. */
export interface TableSnapshot {
  readonly forward: ReadonlyArray<readonly [string, string]>;
  readonly reverse: ReadonlyArray<readonly [string, string]>;
  readonly counters: ReadonlyArray<readonly [string, number]>;
}
