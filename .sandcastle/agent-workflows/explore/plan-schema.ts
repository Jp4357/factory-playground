import { z } from "zod/v4";

// What explore hands back. agent-explore.yml validates it with jq, then posts
// each comment and moves each label according to `tag`.
export const planSchema = z
  .strictObject({
    issues: z
      .array(
        z.strictObject({
          number: z.number().int().describe("Issue number."),
          tag: z
            .enum(["easy-call", "needs-a-human", "blocked"])
            .describe("The verdict. A duplicate copies its survivor's tag."),
          duplicate_of: z
            .number()
            .int()
            .optional()
            .describe(
              "Set only on a duplicate: the lowest-numbered issue in this batch with the same cause. Omit on survivors."
            ),
          comment: z
            .string()
            .min(1)
            .describe("Markdown to post on the issue, exactly as written."),
        })
      )
      .describe("Exactly one entry for every issue in the batch."),
  })
  .describe("The explore plan.");
