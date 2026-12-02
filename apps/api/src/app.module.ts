import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AiService } from './ai/ai.service';
import { ScoringService } from './ai/scoring.service';
import { TailoringService } from './ai/tailoring.service';
import { TokenGuard } from './auth/token.guard';
import { ContactsController } from './contacts/contacts.controller';
import { ContactsService } from './contacts/contacts.service';
import { EventsService } from './events/events.service';
import { FollowUpsService } from './followups/followups.service';
import { LeadsController } from './leads/leads.controller';
import { LeadsService } from './leads/leads.service';
import { CollectorService } from './jobs/collector.service';
import { JobsController } from './jobs/jobs.controller';
import { LivenessService } from './jobs/liveness.service';
import { OutreachController } from './outreach/outreach.controller';
import { OutreachService } from './outreach/outreach.service';
import { PipelineService } from './pipeline/pipeline.service';
import { RunNowController } from './pipeline/run-now.controller';
import { RunNowService } from './pipeline/run-now.service';
import { PrismaModule } from './prisma/prisma.service';

// apps/api/.env first, then a repo-level .env if you keep one there.
const envFiles = ['.env', '../../.env'];

/** Services shared by the API server and the daily pipeline. */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, envFilePath: envFiles }), PrismaModule],
  providers: [AiService, ScoringService, TailoringService, CollectorService, LivenessService, PipelineService, ContactsService, OutreachService, FollowUpsService, LeadsService, EventsService],
  exports: [AiService, ScoringService, TailoringService, CollectorService, LivenessService, PipelineService, ContactsService, OutreachService, FollowUpsService, LeadsService, EventsService],
})
export class PipelineModule {}

/** The HTTP API used by the dashboard. */
@Module({
  imports: [PipelineModule],
  controllers: [JobsController, RunNowController, ContactsController, OutreachController, LeadsController],
  providers: [RunNowService, { provide: APP_GUARD, useClass: TokenGuard }],
})
export class AppModule {}
