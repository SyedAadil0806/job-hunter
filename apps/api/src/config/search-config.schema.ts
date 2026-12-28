import { z } from 'zod';

/** What jobs to look for. Edit cv/search-config.json to change it. */
export const SearchConfigSchema = z.object({
  /** Search terms sent to each job site. */
  queries: z.array(z.string()).min(1),
  /** A job title must contain at least one of these (case-insensitive). */
  titleMustInclude: z.array(z.string()).min(1),
  /** Drop jobs whose title contains any of these (e.g. "senior"). */
  titleExclude: z.array(z.string()).default([]),
  /** Drop jobs whose description contains any of these (e.g. "US citizens only"). */
  descriptionExclude: z.array(z.string()).default([]),
  /** On-site / hybrid jobs are kept only if their location matches one of these. */
  onsiteLocations: z.array(z.string()).default([]),
  /** Remote jobs are dropped if their allowed regions say only one of these. */
  remoteRegionExclude: z.array(z.string()).default([]),
  /** Extra searches sent only to Google Jobs in googleLocations, e.g. UAE startups and urgent hiring. */
  localQueries: z.array(z.string()).default([]),
  /** Web searches sent to SearXNG on the homelab (SEARXNG_URL). They should find single job posts. */
  searxngQueries: z.array(z.string()).default([]),
  /** News searches sent to SearXNG once a day to find UAE startups that just raised money. */
  leadQueries: z.array(z.string()).default([]),
  /** Searches sent to SearXNG once a week to find developer meetups and tech events in the UAE. */
  eventQueries: z.array(z.string()).default([]),
  /** Google Jobs (SerpApi) locations to search. */
  googleLocations: z.array(z.string()).default(['United Arab Emirates']),
  /** Adzuna country codes (Adzuna does not cover the UAE). */
  adzunaCountries: z.array(z.string()).default(['gb']),
  /** Jooble locations. Empty string = anywhere. */
  joobleLocations: z.array(z.string()).default(['Dubai']),
  /** Company job boards that publish open jobs as public JSON (board name as in the board's address). */
  careerBoards: z
    .object({
      greenhouse: z.array(z.string()).default([]),
      lever: z.array(z.string()).default([]),
      ashby: z.array(z.string()).default([]),
    })
    .default({ greenhouse: [], lever: [], ashby: [] }),
  limits: z.object({
    /** Max jobs scored by the AI per run (controls cost / free quota). */
    maxScorePerRun: z.number().int().positive().default(60),
    /** Max CVs tailored per run. Set it as high as maxScorePerRun so every good job gets a CV; leftovers wait for the next run. */
    maxTailorPerRun: z.number().int().nonnegative().default(60),
    /** Only tailor jobs with at least this score (1-5). 4.0 is the Apply band, as in career-ops. */
    minScoreToTailor: z.number().min(1).max(5).default(4),
    /** Drop jobs posted more than this many days ago. */
    maxJobAgeDays: z.number().int().positive().default(7),
    /** Jobs with no posting date are kept this many days after we first find them. */
    maxUndatedAgeDays: z.number().int().positive().default(30),
  }),
});

export type SearchConfig = z.infer<typeof SearchConfigSchema>;
