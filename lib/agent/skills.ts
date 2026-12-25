export type AgentMode = "write" | "reply";

export type AgentSkill = {
  id: string;
  name: string;
  description: string;
  triggers: RegExp;
  instructions: (mode: AgentMode) => string;
};

const DIAGRAM_EXAMPLE = '{"title":"Communication Skills","layout":"mindmap","nodes":[{"id":"center","label":"Communication Skills","icon":"💬","center":true,"shape":"pill","color":"blue"},{"id":"n1","label":"Types of Communication","icon":"🗣️","shape":"box","color":"purple","details":["Verbal - spoken words","Written - letters and emails","Non-verbal - body language"]},{"id":"n2","label":"Process of Communication","icon":"🔁","shape":"box","color":"teal","details":["Sender and message","Channel and medium","Receiver and feedback"]}],"edges":[{"from":"center","to":"n1"},{"from":"center","to":"n2"}]}';

const notesSkill: AgentSkill = {
  id: "notes",
  name: "Study notes",
  description: "Turn a topic, text, or document into short, clear notebook notes with headings, bullets, and key facts.",
  triggers: /\b(note|notes|summar\w*|explain|study|outline|revise|revision|learn|teach|important|points|key|paragraph\w*|write|document|upload)\b/i,
  instructions: (mode) =>
    mode === "write"
      ? [
          "Skill: Study notes.",
          "Split the topic into small blocks. Start with one short heading. Then add short paragraphs (text), bullet lists (list), key term lists, tables, or checklists.",
          "Use add_element with type text (data.text, set data.heading true for headings), list, ordered, checklist (data.items array of strings), or table (data.rows array of rows of strings). Use type sticky only for one short key fact of at most 180 characters.",
          "Keep every element short: text at most 300 characters, list at most 8 short items. Never put a whole page of text in one element.",
          "The app stacks new elements below the existing content and moves overflow to a new page with the same template automatically, so x, y, width, and height can be omitted for text notes.",
          "Also write a one-line summary in the chat reply before the tools block.",
        ].join(" ")
      : [
          "Skill: Study notes.",
          "Answer in clean markdown: short headings (##), short paragraphs (2 to 3 sentences), bullet lists, and a final key-points list. Keep lines short so they fit the notebook page.",
          "If the user asks to put notes on the page, keep the markdown structured; the Add to notebook button adds the blocks and continues on new pages automatically.",
        ].join(" "),
};

const diagramSkill: AgentSkill = {
  id: "diagram",
  name: "Illustrated diagram",
  description: "Draw colorful explanatory illustrations and mind maps: central topic, colored branch cards, emoji icons, bullet details, and connectors. Not plain flowchart boxes.",
  triggers: /\b(draw|diagram\w*|chart\w*|flow\w*|cycle|map|mind\s*map|mindmap|illustrat\w*|visual\w*|infographic|process|layers?|compare|comparison)\b/i,
  instructions: (mode) => [
    "Skill: Illustrated diagram.",
    `Diagram JSON example: ${DIAGRAM_EXAMPLE}`,
    "data.layout is one of: mindmap (topic, parts, types, ideas), flow (steps in order), cycle (repeating loop), layers (levels or stack), grid (side-by-side comparison).",
    "Every node has id, label (2 to 5 words), icon (one emoji that fits the label), details (2 to 4 short bullet facts, each at most 40 characters), shape (pill for the center, box for normal cards, circle or diamond when it helps), color (choose a different one from blue, green, orange, purple, pink, teal, red, yellow, indigo, cyan), and optional x and y percentages from 0 to 100. Set center true on the main topic of a mindmap.",
    "Edges are {\"from\":\"node id\",\"to\":\"node id\",\"label\":\"optional short label\"}. For mindmap link the center node to every branch. For cycle link the nodes in a loop.",
    "Use a mindmap by default when explaining any topic, including topics that describe a cycle: one large central topic bubble plus 5 to 7 distinct branches distributed on both sides, with curved colored connectors. Use the cycle layout only when the user explicitly asks for a cycle or loop diagram. Make each branch a compact, clearly labeled card with 2 to 3 short facts and a small fitting emoji. Use a different color for each branch; keep text concise so the full diagram stays readable on one notebook page. Avoid crossing connectors, overlapping cards, repeated facts, and long paragraphs. Other layouts use 3 to 8 nodes. Every card must have an icon and details. Be colorful and explanatory, never plain boxes only.",
    "Always add a short explanation in the text too.",
    mode === "write"
      ? 'Add the diagram with add_element of type "diagram" and the diagram JSON as data. Omit width and height; the app sizes the diagram and moves it whole to the next page when it does not fit, so it is never cut.'
      : 'Put the diagram in a fenced ```diagram block that holds only the JSON object. The app shows it in the chat and places it on the notebook page for Keep or Discard.',
  ].join(" "),
};

export const AGENT_SKILLS: AgentSkill[] = [diagramSkill, notesSkill];

export function selectSkills(userText: string): AgentSkill[] {
  const text = userText ?? "";
  const matches = AGENT_SKILLS.filter((skill) => skill.triggers.test(text));
  return matches.length ? matches : AGENT_SKILLS;
}

export function buildSkillsPrompt(mode: AgentMode, userText = ""): string {
  const selected = selectSkills(userText);
  const catalog = AGENT_SKILLS.map((skill) => `- ${skill.name}: ${skill.description}`).join("\n");
  const active = selected
    .map((skill) => `### Skill: ${skill.name}\n${skill.instructions(mode)}`)
    .join("\n\n");
  return `Available skills:\n${catalog}\n\nUse the matching skills below and follow their instructions:\n${active}`;
}
