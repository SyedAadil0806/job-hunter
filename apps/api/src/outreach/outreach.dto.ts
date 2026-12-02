import { OutreachStatus } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class DraftOutreachDto {
  @IsOptional() @IsString() contactId?: string;
  @IsOptional() @IsIn(['founder', 'engineer', 'recruiter']) audience?: 'founder' | 'engineer' | 'recruiter';
}

export class ListOutreachQuery {
  @IsOptional() @IsEnum(OutreachStatus) status?: OutreachStatus;
}

export class UpdateOutreachDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(600) shortNote?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(3000) message?: string;
  @IsOptional() @IsEnum(OutreachStatus) status?: OutreachStatus;
}
