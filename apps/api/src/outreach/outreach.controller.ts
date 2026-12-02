import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { DraftOutreachDto, UpdateOutreachDto } from './outreach.dto';
import { OutreachService } from './outreach.service';

@Controller()
export class OutreachController {
  constructor(private readonly outreach: OutreachService) {}

  @Get('jobs/:id/outreach')
  forJob(@Param('id') id: string) {
    return this.outreach.forJob(id);
  }

  /** Writes a new draft with the AI. Nothing is sent: you copy it and send it yourself. */
  @Post('jobs/:id/outreach')
  draft(@Param('id') id: string, @Body() body: DraftOutreachDto) {
    return this.outreach.draft({ jobId: id, ...body });
  }

  @Patch('outreach/:id')
  update(@Param('id') id: string, @Body() body: UpdateOutreachDto) {
    return this.outreach.update(id, body);
  }

  @Delete('outreach/:id')
  remove(@Param('id') id: string) {
    return this.outreach.remove(id);
  }
}
