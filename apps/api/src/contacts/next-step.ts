import { OutreachStatus } from '@prisma/client';

export type NextStep =
  | { step: 'send_draft' } // you wrote a message but haven't sent it
  | { step: 'follow_up' } // reminder date has come
  | { step: 'wait'; until: Date } // sent, waiting for a reply
  | { step: 'keep_talking' } // they replied
  | { step: 'ask_referral'; openJobs: number } // jobs are open at their company and you haven't asked yet
  | { step: 'none' };

/** What to do next with someone, from your latest message to them and the jobs open at their company. */
export function nextStep(latest: { status: OutreachStatus; followUpAt: Date | null } | undefined, openJobs: number, now = new Date()): NextStep {
  if (latest?.status === 'DRAFT') return { step: 'send_draft' };
  if (latest?.status === 'REPLIED') return { step: 'keep_talking' };
  if (latest?.status === 'SENT' && latest.followUpAt) {
    return latest.followUpAt.getTime() <= now.getTime() ? { step: 'follow_up' } : { step: 'wait', until: latest.followUpAt };
  }
  // Never messaged, or the last message went unanswered: a new open job is a new reason to ask.
  if (openJobs > 0 && (!latest || latest.status === 'NO_REPLY')) return { step: 'ask_referral', openJobs };
  return { step: 'none' };
}
