/**
 * Skills the AI added to tailored CVs that the base CV doesn't list.
 * They stay on the CV for the ATS, and are collected here so you know what to learn
 * before an interview. The most-asked skills come first.
 */
export interface CvForLearning {
  job: { id: string; title: string; company: string };
  content: unknown;
}

export interface SkillToLearn {
  skill: string;
  count: number;
  jobs: { id: string; title: string; company: string }[];
}

export function skillsToLearn(versions: CvForLearning[]): SkillToLearn[] {
  const byKey = new Map<string, SkillToLearn>();
  for (const { job, content } of versions) {
    const added = (content as { addedSkills?: unknown })?.addedSkills;
    if (!Array.isArray(added)) continue;
    const seen = new Set<string>();
    for (const raw of added) {
      if (typeof raw !== 'string' || !raw.trim()) continue;
      const key = raw.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = byKey.get(key) ?? { skill: raw.trim(), count: 0, jobs: [] };
      entry.count += 1;
      entry.jobs.push(job);
      byKey.set(key, entry);
    }
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill));
}
