import { Body, Controller, Delete, Get, Param, Post } from "@nestjs/common";
import { IsNotEmpty, IsOptional, IsString } from "class-validator";
import { DiscussionCategoryService } from "./discussion-category.service";
import { Roles } from "../auth/roles.guard";
import { Permission } from "../permissions/permission.guard";

class CreateCategoryDto {
  @IsString() @IsNotEmpty() key: string;
  @IsString() @IsNotEmpty() name: string;
  @IsOptional() @IsString() description?: string;
}

@Controller("discussion/categories")
export class DiscussionCategoryController {
  constructor(private readonly service: DiscussionCategoryService) {}

  @Get()
  @Permission("เข้าถึงกระดานสนทนา")
  list() {
    return this.service.listWithSummary();
  }

  @Post()
  @Roles("admin")
  create(@Body() dto: CreateCategoryDto) {
    return this.service.create(dto.key, dto.name, dto.description);
  }

  @Delete(":id")
  @Roles("admin")
  remove(@Param("id") id: string) {
    return this.service.remove(id);
  }
}
