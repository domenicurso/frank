import { z } from "zod";
import type { FrankGuildSettings } from "@/configuration/types";
import type { ResponseSnapshot } from "@/character/types";

export const attentionAssessmentSchema = z.object({
  addressee: z.enum(["frank", "another_person", "whole_room", "unclear"]),
  relation: z.enum(["answer_to_frank", "followup_to_frank", "new_topic"]),
  content: z.enum(["substantive", "acknowledgement", "unfinished"]),
  invitation: z.enum(["question_to_room", "invited_into_bit", "none"]),
});

export type AttentionAssessment = z.infer<typeof attentionAssessmentSchema>;
export type AttentionAction = "respond" | "ignore" | "wait";

export function decideAssessedAttention(options: {
  assessment: AttentionAssessment;
  settings: FrankGuildSettings;
  coolingDown: boolean;
}): AttentionAction {
  const { assessment, settings } = options;
  if (assessment.addressee === "another_person") return "ignore";
  if (assessment.content === "acknowledgement") return "ignore";
  const directed = assessment.addressee === "frank" ||
    assessment.relation !== "new_topic";
  if (directed) return assessment.content === "unfinished" ? "wait" : "respond";
  if (settings.attentionMode !== "opportunistic" || options.coolingDown ||
      settings.opportunismLevel === 0) return "ignore";
  return assessment.invitation !== "none" && assessment.content === "substantive"
    ? "respond" : "ignore";
}

export function isExplicitlyAddressed(snapshot: ResponseSnapshot): boolean {
  return snapshot.attentionDecision.reason === "direct_mention" ||
    snapshot.attentionDecision.reason === "reply_to_bot";
}
