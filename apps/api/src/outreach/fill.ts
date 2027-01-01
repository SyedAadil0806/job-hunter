/**
 * The AI writes placeholders instead of real names, so names never leave your
 * database. They are filled in here, after the AI has answered.
 */
export interface Fill {
  /** Their first name. Unknown for a cold note: the placeholder stays for you to fill. */
  name?: string;
  myName: string;
  jobLink?: string;
}

/** LinkedIn's limit for a note on a connection request. */
export const SHORT_NOTE_MAX = 300;

export function fillPlaceholders(text: string, f: Fill): string {
  return text
    .replace(/\[(?:my name|your name|candidate name)\]/gi, f.myName)
    .replace(/\[(?:name|first name|their name|recipient(?: name)?)\]/gi, () => f.name ?? '[Name]')
    .replace(/\[(?:job link|job url|link)\]/gi, (m) => f.jobLink ?? m)
    .replace(/[–—]/g, '-')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/** Cuts a note to the limit at the end of a sentence (or a word), never mid-word. */
export function fitShortNote(text: string, max = SHORT_NOTE_MAX): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  if (sentence > max * 0.5) return cut.slice(0, sentence + 1);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '')}…`;
}

/**
 * Small local models sometimes leave the short note empty or write only "Hi [Name],".
 * Then the note is made from the start of the full message, without its sign-off.
 */
export function shortNoteOrFromMessage(note: string, message: string, max = SHORT_NOTE_MAX): string {
  const n = note.replace(/\s+/g, ' ').trim();
  if (n.replace(/^hi\s+\[?[\w ]+\]?,?/i, '').trim().length >= 20) return fitShortNote(n, max);
  const body = message
    .replace(/\n+(?:best|kind regards|regards|thanks|thank you|cheers)[^\n]*(?:\n[^\n]*)?\s*$/i, '')
    .replace(/\n+\[my name\]\s*$/i, '');
  return fitShortNote(body, max);
}
