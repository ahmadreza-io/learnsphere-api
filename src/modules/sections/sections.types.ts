import type { sections } from "@/shared/db/schema/sections.schema.js";
export type Section = typeof sections.$inferSelect;
export type newSection = typeof sections.$inferInsert;

export type {
  CreateSectionInput,
  UpdateSectionInput,
  CourseIdParams,
  SectionIdParams,
  ReorderSectionsInput,
} from "./sections.schema.js";
