/**
 * Reads the Connections.csv file from LinkedIn's "Get a copy of your data".
 * The file starts with a few "Notes" lines, then a header row:
 * First Name, Last Name, URL, Email Address, Company, Position, Connected On.
 */
export interface LinkedInConnection {
  firstName: string;
  lastName: string;
  linkedinUrl?: string;
  email?: string;
  company: string;
  position?: string;
  connectedOn?: Date;
}

/** Plain CSV rules: commas, quoted fields, "" for a quote, line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "01 Dec 2026" -> Date (UTC). Anything else -> undefined. */
function parseConnectedOn(s: string): Date | undefined {
  const m = /^(\d{1,2})\s+([a-z]{3})[a-z]*\s+(\d{4})$/i.exec(s.trim());
  if (!m) return undefined;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  return month < 0 ? undefined : new Date(Date.UTC(Number(m[3]), month, Number(m[1])));
}

export function parseLinkedInConnections(text: string): LinkedInConnection[] {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  const headerAt = rows.findIndex((r) => r.map((c) => c.trim().toLowerCase()).includes('first name'));
  if (headerAt < 0) throw new Error('This does not look like LinkedIn\'s Connections.csv (no "First Name" column).');
  const header = rows[headerAt].map((c) => c.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const at = (r: string[], name: string) => (col(name) >= 0 ? (r[col(name)] ?? '').trim() : '');

  const out: LinkedInConnection[] = [];
  for (const r of rows.slice(headerAt + 1)) {
    const firstName = at(r, 'first name');
    const company = at(r, 'company');
    if (!firstName || !company) continue; // no company: nothing to match against jobs
    out.push({
      firstName,
      lastName: at(r, 'last name'),
      linkedinUrl: at(r, 'url') || undefined,
      email: at(r, 'email address') || undefined,
      company,
      position: at(r, 'position') || undefined,
      connectedOn: parseConnectedOn(at(r, 'connected on')),
    });
  }
  return out;
}
