import { z } from "zod";

/**
 * Text parsed as JSON, for piping into the schema of what it should hold. A failure leaves out the
 * parser's message, which quotes the text and so could quote a token.
 */
export const jsonText: z.ZodType<unknown, string> = z
  .string()
  .transform((text, context): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      context.addIssue({ code: "custom", message: "Expected JSON." });
      return z.NEVER;
    }
  });
