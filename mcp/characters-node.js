// Node only: loads the modular character library (src/modular-characters/library.json and cast.json) for add_character.
// Imported for its effect by the Node entry points (server.js, http.js, bin/workshop.mjs); the chat widget has its own copy.
import { readFileSync } from 'node:fs';
import { setCharacterLibrary } from './characters.js';

const file = (name) => JSON.parse(readFileSync(new URL(`../src/modular-characters/${name}`, import.meta.url), 'utf8'));
setCharacterLibrary(file('library.json'), file('cast.json'));
