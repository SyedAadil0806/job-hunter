import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { LeadStatus } from '@prisma/client';
import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { OutreachService } from '../outreach/outreach.service';
import { LeadsService } from './leads.service';

class ListLeadsQuery {
  @IsOptional() @IsEnum(LeadStatus) status?: LeadStatus;
}
class UpdateLeadDto {
  @IsEnum(LeadStatus) status!: LeadStatus;
}
class DraftLeadDto {
  @IsOptional() @IsIn(['founder', 'engineer', 'recruiter']) audience?: 'founder' | 'engineer' | 'recruiter';
}

@Controller('leads')
export class LeadsController {
  constructor(
    private readonly leads: LeadsService,
    private readonly outreach: OutreachService,
  ) {}

  @Get()
  list(@Query() q: ListLeadsQuery) {
    return this.leads.list(q.status);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: UpdateLeadDto) {
    return this.leads.setStatus(id, body.status);
  }

  @Get(':id/outreach')
  messages(@Param('id') id: string) {
    return this.outreach.forLead(id);
  }

  /** A short note asking if they're hiring developers. You send it yourself. */
  @Post(':id/outreach')
  draft(@Param('id') id: string, @Body() body: DraftLeadDto) {
    return this.outreach.draft({ leadId: id, audience: body.audience ?? 'founder' });
  }
}
