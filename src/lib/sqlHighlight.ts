/** Tiny SQL tokenizer for syntax highlighting (no dependencies). */
export type TokenKind = 'kw' | 'ty' | 'str' | 'com' | 'num' | 'id' | 'plain';
export interface Token { kind: TokenKind; text: string }

const KEYWORDS = new Set(
  ('create or replace table if not exists sequence start increment comment cluster by partition partitioned primary key foreign ' +
    'references constraint enforced options default null autoincrement tblproperties using iceberg description').split(' '),
);
const TYPES = new Set(
  ('varchar number float boolean date timestamp_ntz timestamp_tz variant string int64 numeric bignumeric float64 bool datetime ' +
    'timestamp json int bigint decimal double date_trunc datetime_trunc timestamp_trunc years months days hours bucket truncate nextval').split(' '),
);

const RE = /(--[^\n]*)|('(?:[^'\\]|\\.|'')*')|("(?:[^"\\]|\\.)*")|(`[^`]*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|(\s+|.)/g;

export function tokenizeSql(sql: string): Token[] {
  const out: Token[] = [];
  for (const m of sql.matchAll(RE)) {
    const [text, com, sq, dq, bq, num, word] = m;
    if (com) out.push({ kind: 'com', text });
    else if (sq || dq) out.push({ kind: 'str', text });
    else if (bq) out.push({ kind: 'id', text });
    else if (num) out.push({ kind: 'num', text });
    else if (word) {
      const l = word.toLowerCase();
      out.push({ kind: KEYWORDS.has(l) ? 'kw' : TYPES.has(l) ? 'ty' : 'plain', text });
    } else out.push({ kind: 'plain', text });
  }
  return out;
}
