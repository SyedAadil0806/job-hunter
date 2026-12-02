import { IsOptional, IsString, IsUrl, MaxLength, MinLength } from 'class-validator';

export class CreateContactDto {
  @IsString() @MinLength(1) @MaxLength(100) firstName!: string;
  @IsOptional() @IsString() @MaxLength(100) lastName?: string;
  @IsString() @MinLength(1) @MaxLength(200) company!: string;
  @IsOptional() @IsString() @MaxLength(200) position?: string;
  @IsOptional() @IsUrl({ require_protocol: true }) @MaxLength(300) linkedinUrl?: string;
  @IsOptional() @IsString() @MaxLength(200) email?: string;
  @IsOptional() @IsString() @MaxLength(200) howKnown?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class UpdateContactDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) firstName?: string;
  @IsOptional() @IsString() @MaxLength(100) lastName?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) company?: string;
  @IsOptional() @IsString() @MaxLength(200) position?: string;
  @IsOptional() @IsUrl({ require_protocol: true }) @MaxLength(300) linkedinUrl?: string;
  @IsOptional() @IsString() @MaxLength(200) email?: string;
  @IsOptional() @IsString() @MaxLength(200) howKnown?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class ImportContactsDto {
  /** The text of LinkedIn's Connections.csv. */
  @IsString() @MinLength(1) @MaxLength(5_000_000) csv!: string;
}
