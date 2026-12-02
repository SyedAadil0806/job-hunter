export type JobStatus = 'NEW' | 'FILTERED' | 'SCORED' | 'READY' | 'APPLIED' | 'SKIPPED';
export type ApplicationStatus = 'APPLIED' | 'RESPONDED' | 'ASSESSMENT' | 'INTERVIEW' | 'OFFER' | 'HIRED' | 'REJECTED' | 'GHOSTED' | 'WITHDRAWN';
export const APPLICATION_STATUSES: ApplicationStatus[] = ['APPLIED', 'RESPONDED', 'ASSESSMENT', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED', 'GHOSTED', 'WITHDRAWN'];

/** Someone you know at a job's company. */
export interface KnownContact {
  id: string;
  firstName: string;
  lastName: string;
  position: string | null;
  linkedinUrl: string | null;
  howKnown: string;
}

/** What to do next with someone (worked out by the API). */
export type NextStep =
  | { step: 'send_draft' }
  | { step: 'follow_up' }
  | { step: 'wait'; until: string }
  | { step: 'keep_talking' }
  | { step: 'ask_referral'; openJobs: number }
  | { step: 'none' };

export interface Contact extends KnownContact {
  company: string;
  email: string | null;
  notes: string | null;
  source: 'LINKEDIN' | 'MANUAL';
  openJobs: number;
  next: NextStep;
  outreaches: { status: OutreachStatus; sentAt: string | null; followUpAt: string | null; createdAt: string }[];
  _count: { outreaches: number };
}

export interface ContactDetail extends Omit<Contact, 'outreaches' | 'openJobs' | '_count'> {
  outreaches: { id: string; kind: Outreach['kind']; status: OutreachStatus; sentAt: string | null; followUpAt: string | null; createdAt: string; job: { id: string; title: string; company: string } | null }[];
  jobs: { id: string; title: string; company: string; status: JobStatus; score: number | null }[];
}

export type ContactInput = Partial<Pick<Contact, 'lastName' | 'position' | 'linkedinUrl' | 'email' | 'howKnown' | 'notes'>> & {
  firstName: string;
  company: string;
};

export type OutreachStatus = 'DRAFT' | 'SENT' | 'REPLIED' | 'NO_REPLY';
export type Audience = 'founder' | 'engineer' | 'recruiter';

/** A message you might send about a job. You always send it yourself. */
export interface Outreach {
  id: string;
  jobId: string | null;
  kind: 'REFERRAL_ASK' | 'COLD_NOTE' | 'FOLLOW_UP' | 'SPECULATIVE';
  shortNote: string;
  message: string;
  status: OutreachStatus;
  sentAt: string | null;
  followUpAt: string | null;
  createdAt: string;
  contact: { id: string; firstName: string; lastName: string; linkedinUrl: string | null } | null;
  /** Only on the all-messages list. */
  job?: { id: string; title: string; company: string } | null;
  lead?: { id: string; company: string } | null;
}

export type LeadStatus = 'NEW' | 'CONTACTED' | 'SKIPPED';

/** A UAE startup that just raised money. */
export interface StartupLead {
  id: string;
  company: string;
  amount: string | null;
  round: string | null;
  sector: string | null;
  location: string | null;
  summary: string;
  sourceTitle: string;
  sourceUrl: string;
  status: LeadStatus;
  createdAt: string;
  _count: { outreaches: number };
}

export interface JobSummary {
  id: string;
  source: string;
  title: string;
  company: string;
  location: string;
  isRemote: boolean;
  url: string;
  salary: string | null;
  tags: string[];
  postedAt: string | null;
  status: JobStatus;
  /** 1-5, one decimal */
  score: number | null;
  scoreReason: string | null;
  scoreFactors: Record<string, { score: number | null; note: string }> | null;
  scoreConfidence: 'low' | 'medium' | 'high' | null;
  hardStop: boolean;
  matchedSkills: string[];
  missingSkills: string[];
  redFlags: string[];
  createdAt: string;
  application: { id: string; status: ApplicationStatus; appliedAt: string } | null;
  _count: { cvVersions: number };
  /** Up to 3 people you know at this company. */
  contacts: KnownContact[];
}

export interface JobDetail extends Omit<JobSummary, '_count' | 'application'> {
  description: string;
  application: Application | null;
  cvVersions: { id: string; coverLetter: string; model: string; createdAt: string; content: { summary: string; title?: string; addedSkills?: string[] } }[];
  /** Which of the job's keywords the latest CV contains. */
  ats: { found: string[]; missing: string[]; percent: number | null } | null;
}

export interface Application {
  id: string;
  jobId: string;
  status: ApplicationStatus;
  notes: string | null;
  appliedAt: string;
  job?: Pick<JobSummary, 'id' | 'title' | 'company' | 'location' | 'isRemote' | 'url' | 'source' | 'score'>;
}

export interface SkillToLearn {
  skill: string;
  count: number;
  jobs: { id: string; title: string; company: string }[];
}

export interface Stats {
  jobs: Partial<Record<JobStatus, number>>;
  applications: Partial<Record<ApplicationStatus, number>>;
  lastRun: { startedAt: string; finishedAt: string | null; newJobs: number; scored: number; tailored: number; errors: string[] } | null;
}

const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const TOKEN_KEY = 'jh-token';

export const token = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY) ?? '';
    } catch {
      return '';
    }
  },
  set: (t: string) => {
    try {
      localStorage.setItem(TOKEN_KEY, t);
    } catch {
      /* private mode: token lives only for this tab */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  },
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function raw(path: string, init: RequestInit = {}, authToken = token.get()): Promise<Response> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'x-api-token': authToken, ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      msg = Array.isArray(body.message) ? body.message.join(', ') : (body.message ?? msg);
    } catch {
      /* not json */
    }
    throw new ApiError(msg, res.status);
  }
  return res;
}

const json = async <T>(path: string, init?: RequestInit) => (await raw(path, init)).json() as Promise<T>;

export const api = {
  check: (t: string) => raw('/stats', {}, t).then(() => true),
  stats: () => json<Stats>('/stats'),
  sources: () => json<Record<string, string>>('/sources'),
  runNowStatus: () => json<{ enabled: boolean; running: boolean }>('/run-now'),
  runNow: () => json<{ started: true }>('/run-now', { method: 'POST' }),
  jobs: (params: { status?: JobStatus; minScore?: number; q?: string }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v !== undefined && v !== '' && qs.set(k, String(v)));
    return json<{ items: JobSummary[]; total: number }>(`/jobs?${qs}`);
  },
  job: (id: string) => json<JobDetail>(`/jobs/${id}`),
  skillsToLearn: () => json<SkillToLearn[]>('/skills-to-learn'),
  outreach: (jobId: string) => json<Outreach[]>(`/jobs/${jobId}/outreach`),
  draftOutreach: (jobId: string, body: { contactId?: string; audience?: Audience }) =>
    json<Outreach>(`/jobs/${jobId}/outreach`, { method: 'POST', body: JSON.stringify(body) }),
  updateOutreach: (id: string, body: { shortNote?: string; message?: string; status?: OutreachStatus }) =>
    json<Outreach>(`/outreach/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  removeOutreach: (id: string) => json(`/outreach/${id}`, { method: 'DELETE' }),
  contacts: (q?: string) => json<Contact[]>(`/contacts${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  contact: (id: string) => json<ContactDetail>(`/contacts/${id}`),
  updateContact: (id: string, body: Partial<ContactInput>) => json<Contact>(`/contacts/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  leads: (status?: LeadStatus) => json<StartupLead[]>(`/leads${status ? `?status=${status}` : ''}`),
  setLeadStatus: (id: string, status: LeadStatus) => json<StartupLead>(`/leads/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  leadOutreach: (id: string) => json<Outreach[]>(`/leads/${id}/outreach`),
  draftLeadOutreach: (id: string, audience: Audience = 'founder') =>
    json<Outreach>(`/leads/${id}/outreach`, { method: 'POST', body: JSON.stringify({ audience }) }),
  allOutreach: (status?: OutreachStatus) => json<Outreach[]>(`/outreach${status ? `?status=${status}` : ''}`),
  addContact: (body: ContactInput) => json<Contact>('/contacts', { method: 'POST', body: JSON.stringify(body) }),
  removeContact: (id: string) => json(`/contacts/${id}`, { method: 'DELETE' }),
  importContacts: (csv: string) =>
    json<{ read: number; added: number; updated: number }>('/contacts/import', { method: 'POST', body: JSON.stringify({ csv }) }),
  tailor: (id: string) => json<{ id: string }>(`/jobs/${id}/tailor`, { method: 'POST' }),
  skip: (id: string) => json(`/jobs/${id}/skip`, { method: 'POST' }),
  unskip: (id: string) => json(`/jobs/${id}/unskip`, { method: 'POST' }),
  apply: (id: string, notes?: string) => json<Application>(`/jobs/${id}/apply`, { method: 'POST', body: JSON.stringify({ notes }) }),
  applications: () => json<Application[]>('/applications'),
  updateApplication: (id: string, body: { status?: ApplicationStatus; notes?: string }) =>
    json<Application>(`/applications/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  removeApplication: (id: string) => json(`/applications/${id}`, { method: 'DELETE' }),
  async downloadCv(id: string, format: 'pdf' | 'docx' = 'pdf') {
    const fallbackName = `CV.${format}`;
    const res = await raw(`/jobs/${id}/cv.${format}`);
    const name = res.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] ?? fallbackName;
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },
};
