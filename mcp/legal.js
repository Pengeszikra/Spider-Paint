// The content disclaimer for the MCP servers (stdio server.js, HTTP http.js, the MCP App workshop-app.js): a sentence for
// their instructions, and the full text (the repository's DISCLAIMER.md / DISCLAIMER.hu.md) as two resources. No tool call
// is needed to see it, and nothing here stands in for the host's own safety policies.
import { readFileSync } from 'node:fs';

export const LEGAL_NOTE =
  'Content: these are general-purpose 3D creation tools; what an AI makes with them is not necessarily endorsed or approved by the developers, the user and the AI operator remain responsible for how it is used, and applicable laws and the host platform\'s policies must be respected (the full text: the legal://disclaimer resource, legal://disclaimer.hu in Hungarian, or DISCLAIMER.md).';

const RESOURCES = [
  { uri: 'legal://disclaimer', name: 'Content disclaimer', description: 'User-generated and AI-generated content disclaimer (English)', mimeType: 'text/markdown', file: 'DISCLAIMER.md' },
  { uri: 'legal://disclaimer.hu', name: 'Felelősségi nyilatkozat', description: 'Felelősségi nyilatkozat a létrehozott tartalmakról (magyarul)', mimeType: 'text/markdown', file: 'DISCLAIMER.hu.md' },
];

/** resources/list entries */
export const legalResources = () => RESOURCES.map(({ file, ...r }) => r);

/** resources/read result for a legal:// uri, or null */
export const readLegal = (uri) => {
  const r = RESOURCES.find((x) => x.uri === uri);
  if (!r) return null;
  let text;
  try {
    text = readFileSync(new URL(`../${r.file}`, import.meta.url), 'utf8');
  } catch {
    text = `# ${r.name}\n\nThe file ${r.file} is not beside this server.`;
  }
  return { contents: [{ uri: r.uri, mimeType: r.mimeType, text }] };
};
