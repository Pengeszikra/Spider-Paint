// Characters for the model tools (add_character, style_character, character_words): the figure generator of src/figures/ and its
// language of words, so a person made by a tool is the same as one made in the viewer's character panel. Pure code, no files to
// load: Node, the chat workshop's widget and the page all run the same modules.
import { figureOf as toSpec, wordsOf as toWords, figureGuide, GUIDE_TOPICS, FIGURE_EXAMPLE as EXAMPLE, FIGURE_BRIEF as BRIEF } from '../src/figures/words.mjs';
import { figurePrototypes as toPrototypes } from '../src/figures/figure.mjs';

export const figureOf = toSpec;
export const wordsOf = toWords;
export const figurePrototypes = toPrototypes;
export const FIGURE_EXAMPLE = EXAMPLE;
export const FIGURE_BRIEF = BRIEF;

/** The vocabulary, and what a line of words comes to. */
export const characterWords = ({ topic, class: line } = {}) => {
  if (line === undefined) return { words: figureGuide(topic) };
  const spec = toSpec(line), { height, seat, triangles } = toPrototypes(spec);
  return { class: toWords(spec), height: +height.toFixed(3), ...(seat !== null && { seat_height: +seat.toFixed(3) }), triangles, ...(topic !== undefined && { words: figureGuide(topic) }) };
};
export const characterWordsTool = {
  name: 'character_words',
  description: `The words that describe a person for add_character and style_character: body types, faces, hair, clothes, colours, poses, ready-made people. No argument: all of it (about 3500 letters); topic: one part. With class: checks a line of words without building anything, and gives it back in full with the height it makes. E.g. { class: "random-42 age-old" } writes that random person out in words, to change from there.`,
  inputSchema: { type: 'object', properties: { topic: { type: 'string', enum: GUIDE_TOPICS, description: 'one part of the vocabulary' }, class: { type: 'string', description: 'a line of words to check and write out' } } },
  annotations: { title: 'Character words', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: (args) => characterWords(args),
};
