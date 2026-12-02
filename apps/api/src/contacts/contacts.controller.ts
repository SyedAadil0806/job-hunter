import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ContactsService } from './contacts.service';
import { CreateContactDto, ImportContactsDto, UpdateContactDto } from './contacts.dto';

@Controller('contacts')
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get()
  list(@Query('q') q?: string) {
    return this.contacts.list(q);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.contacts.get(id);
  }

  @Post()
  create(@Body() body: CreateContactDto) {
    return this.contacts.create(body);
  }

  /** Upload LinkedIn's Connections.csv as text. Safe to repeat: known people are updated, not doubled. */
  @Post('import')
  import(@Body() body: ImportContactsDto) {
    return this.contacts.importLinkedIn(body.csv);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: UpdateContactDto) {
    return this.contacts.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.contacts.remove(id);
  }
}
