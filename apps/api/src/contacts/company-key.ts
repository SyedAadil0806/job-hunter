/**
 * One key per company, so "Acme Technologies FZ-LLC" on LinkedIn matches "Acme" on a
 * job post. Legal forms and generic words are dropped. If that leaves nothing (a
 * company really called "Tech Group"), the plain cleaned name is used instead.
 */
const LEGAL = /\b(inc|llc|l\.l\.c|ltd|limited|fz|fze|fzco|fz-llc|dmcc|gmbh|bv|plc|co|corp|corporation|company|pvt|pjsc|psc|sa|ag)\b\.?/g;
const GENERIC = /\b(the|technologies|technology|tech|labs?|group|holdings?|solutions|software|systems|digital|global|international|uae|dubai|abu dhabi|middle east|mena|me)\b/g;

const clean = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/&/g, ' and ')
    .replace(LEGAL, ' ')
    .replace(/[^a-z0-9+#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function companyKey(name: string | null | undefined): string {
  const base = clean(name ?? '');
  const core = base.replace(GENERIC, ' ').replace(/\s+/g, ' ').trim();
  return core || base;
}
