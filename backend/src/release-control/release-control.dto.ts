import { Type } from "class-transformer";
import { IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Min, ValidateNested } from "class-validator";

export class ArtifactVersionReferenceDto {
  @IsString() @IsNotEmpty() artifactId: string;
  @IsString() @IsNotEmpty() artifactType: string;
  @IsString() @IsNotEmpty() version: string;
  @IsString() @IsNotEmpty() checksum: string;
}

export class RegisterReleaseCandidateDto {
  @IsString() @IsNotEmpty() releaseCandidateId: string;
  @IsIn(["SOFTWARE", "COURSE"]) candidateType: "SOFTWARE" | "COURSE";
  @IsString() @IsNotEmpty() candidateVersion: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => ArtifactVersionReferenceDto)
  artifactReferences: ArtifactVersionReferenceDto[];
  @IsOptional() @IsBoolean() assessmentApplicable?: boolean;
  @IsInt() @Min(0) p0Blockers: number;
  @IsInt() @Min(0) p1Blockers: number;
  @IsString() @IsNotEmpty() idempotencyKey: string;
}

export class RecordGateEvidenceDto {
  @IsIn(["AG07", "AG17", "AG18", "AG23", "AG24", "AG26"])
  gateAgent: "AG07" | "AG17" | "AG18" | "AG23" | "AG24" | "AG26";
  @IsIn(["PASSED", "FAILED"]) status: "PASSED" | "FAILED";
  @ValidateNested() @Type(() => ArtifactVersionReferenceDto)
  artifact: ArtifactVersionReferenceDto;
  @IsInt() @Min(0) p0Blockers: number;
  @IsInt() @Min(0) p1Blockers: number;
  @IsString() @IsNotEmpty() idempotencyKey: string;
}

export class RecordFinalDecisionDto {
  @IsIn(["RELEASED", "REJECTED"]) decision: "RELEASED" | "REJECTED";
  @IsString() @IsNotEmpty() rationale: string;
  @IsString() @IsNotEmpty() idempotencyKey: string;
}
