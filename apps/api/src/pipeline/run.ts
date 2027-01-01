import 'reflect-metadata';
import { appendFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { PipelineModule } from '../app.module';
import { FollowUpsService } from '../followups/followups.service';
import { buildDigest, ntfyMessages, sendNtfy, sendTelegram } from './notify';
import { ALL_STEPS, PipelineService, Step } from './pipeline.service';

/**
 * CLI entry used by GitHub Actions every morning:
 *   npm run pipeline                  -> collect + score + tailor
 *   npm run pipeline -- --only=collect,score
 */
async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const steps = (onlyArg ? onlyArg.split('=')[1].split(',') : ALL_STEPS) as Step[];

  const app = await NestFactory.createApplicationContext(PipelineModule, { logger: ['log', 'warn', 'error'] });
  try {
    const result = await app.get(PipelineService).run(steps);

    // Nice summary on the GitHub Actions run page.
    if (process.env.GITHUB_STEP_SUMMARY) {
      const lines = [
        '## Job hunt run',
        '',
        `| Collected | New | Filtered out | Scored | CVs tailored |`,
        `|---|---|---|---|---|`,
        `| ${result.collected} | ${result.newJobs} | ${result.filtered} | ${result.scored} | ${result.tailored} |`,
        '',
        '### Ready to apply',
        ...(result.ready.length
          ? result.ready.map((j) => `- **${j.score?.toFixed(1) ?? '-'}/5** — [${j.title} @ ${j.company}](${j.url}) (${j.location})`)
          : ['Nothing new today.']),
        ...(result.errors.length ? ['', '### Warnings', ...result.errors.map((e) => `- ${e}`)] : []),
      ];
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
    }

    // Reminders go only to your private Telegram or ntfy topic, never to the public run summary above.
    const followUps = app.get(FollowUpsService);
    const due = await followUps.due();
    const digest = {
      newJobs: result.newJobs,
      newlyReady: result.newlyReady,
      errors: result.errors,
      tailorRan: steps.includes('tailor'),
      dashboardUrl: process.env.DASHBOARD_URL,
      followUps: due,
      newLeads: result.newLeads,
      newEvents: result.newEvents,
    };
    // Telegram and/or ntfy, whichever is set up.
    const [telegram, ntfy] = await Promise.all([sendTelegram(buildDigest(digest)), sendNtfy(ntfyMessages(digest))]);
    const sent = telegram || ntfy;
    // Only move reminders on once they reached you, so none gets lost.
    if (sent) await followUps.markReminded(due);
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
