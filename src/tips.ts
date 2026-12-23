export const TIP_TOPICS = [
  { value: "prompting", label: "Writing AI prompts" },
  { value: "ai", label: "Using AI tools" },
  { value: "coding", label: "Programming" },
  { value: "productivity", label: "Productivity" },
  { value: "security", label: "Online safety" },
] as const;

export type TipTopic = (typeof TIP_TOPICS)[number];

export function buildTipPrompt(topic: TipTopic, avoid: readonly string[] = []): string {
  const skip = avoid.length ? ` Do not repeat any of these earlier tips:\n- ${avoid.join("\n- ")}` : "";
  return (
    `Give one practical and accurate tip about ${topic.label.toLowerCase()} for a community of AI users and developers. ` +
    `Use 2 to 4 sentences in English, with a tiny example if it helps. No introduction and no closing remarks.${skip}`
  );
}
