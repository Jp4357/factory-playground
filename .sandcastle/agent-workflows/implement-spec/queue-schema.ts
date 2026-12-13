import { z } from "zod/v4";

// What decompose hands back. agent-implement-spec.yml checks the ordering,
// then files one `spec:<n>` issue per ticket.
export const queueSchema = z
  .strictObject({
    tickets: z
      .array(
        z.strictObject({
          position: z
            .number()
            .int()
            .min(1)
            .describe("Build order, from 1. Unique."),
          title: z
            .string()
            .max(100)
            .describe("Issue title: what the ticket delivers for a user."),
          body: z
            .string()
            .describe(
              "Markdown with a `## What` and a `## Done when`. The reviewer checks the PR against Done when, so make every line of it checkable."
            ),
          shape: z
            .enum(["api", "web", "api-and-web", "schema-change"])
            .describe(
              "Where most of the change lands. api: apps/api with pytest tests. web: apps/web with vitest tests and no API change. api-and-web: an endpoint plus the page using it. schema-change: SCHEMA in apps/api/app/db.py and its readers."
            ),
          depends_on: z
            .array(z.number().int().min(1))
            .describe(
              "Positions that must be merged first, all lower than this one. Empty: can start at once, in parallel with the others."
            ),
        })
      )
      .min(1)
      .max(10)
      .describe("The tickets. More than about eight means two specs."),
  })
  .describe("The spec as an ordered queue.");
