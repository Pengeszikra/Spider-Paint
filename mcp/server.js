#!/usr/bin/env node
// (from 3Draft 8fa6688; spider-paint's own since: the engine itself comes from 3Draft, in mcp/engine)
// 3Draft MCP server: JSON-RPC 2.0 over stdio, one JSON message per line.
// No dependencies. stdout carries the protocol only; logs go to stderr.

import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { createScene } from './scene.js';
import './characters-node.js'; // the modular character library for add_character
import { startLive } from './live.js';
import { LEGAL_NOTE, legalResources, readLegal } from './legal.js';
import { SKILL_NOTE, getSkillPrompt, modelingSkillTool, readSkill, skillPrompts, skillResources } from './skills.js';
import { version } from './engine/index.js';

const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];

const INSTRUCTIONS = [
  'You are modelling in 3Draft, a minimalist 3D engine: flat-colored convex faces, no textures.',
  'Y is up, the ground is y = 0, units are arbitrary. Faces are counter-clockwise seen from outside.',
  'Build with add_box / add_extrusion (add_mesh for raw geometry), then ALWAYS look: call render (a sheet of four views by default),',
  'read the SVG, then fix. inspect checks the geometry, pick turns a pixel of a render into a 3D point and a surface normal.',
  'The user can watch the scene live: call the viewer tool for the URL and tell them to open it (it updates after every change).',
  'With a viewer open you can also steer it: view_example loads a bundled scene (deepsky: 1000 galaxies, 400 black holes, 3000 stars; stars, milkyway, globe, bridge...),',
  'view_target aims at an object by name, view_camera puts the eye somewhere (light years in a star map), view_vehicle switches starship / car / none, view_air sets the background colour, the fog and the light, view_state reads what it shows.',
  'Name objects after what they are ("seat", "leg_fl") so you can transform, recolor and remove them later.',
  'Repeated things (trees, rocks, posts, needle rings): model ONE, group it if it has parts (a group\'s name works like an object\'s: transform, place_on, recolor, remove and instance take it whole, and groups nest), then place many copies in one call with instance { name, source, copies: [{ at, scale, rotate_y, color }] }; colour faces of one mesh instead of adding separate cap objects.',
  SKILL_NOTE,
  LEGAL_NOTE,
].join(' ');

const reply = (msg) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`);
const error = (id, code, message) => reply({ id, error: { code, message } });

export const serve = (input = process.stdin, { live = process.env['3DRAFT_LIVE'] !== '0', port = Number(process.env['3DRAFT_PORT']) || 5173 } = {}) => {
  const scene = createScene();
  let liveServer = null;
  if (live) {
    startLive(scene, { port }).then((l) => {
      if (!l) return console.error('3draft-mcp: no free port for the live viewer');
      liveServer = l;
      scene.info.live = l;
      console.error(`3draft-mcp: live viewer at ${l.url}`);
    });
  }

  const handle = (req) => {
    const { id, method, params } = req;
    const isRequest = id !== undefined && id !== null;
    if (!isRequest) return; // notifications (initialized, cancelled, ...) need no answer
    switch (method) {
      case 'initialize': {
        const asked = params?.protocolVersion;
        return reply({
          id,
          result: {
            protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
            capabilities: { tools: {}, resources: {}, prompts: {} },
            serverInfo: { name: 'spider-paint', version },
            instructions: INSTRUCTIONS,
          },
        });
      }
      case 'ping':
        return reply({ id, result: {} });
      case 'resources/list':
        return reply({ id, result: { resources: [...legalResources(), ...skillResources()] } });
      case 'prompts/list':
        return reply({ id, result: { prompts: skillPrompts() } });
      case 'prompts/get': {
        const p = getSkillPrompt(params?.name, params?.arguments);
        return p ? reply({ id, result: p }) : error(id, -32602, `no prompt: ${params?.name}`);
      }
      case 'resources/read': {
        const r = readLegal(params?.uri) ?? readSkill(params?.uri);
        return r ? reply({ id, result: r }) : error(id, -32002, 'resource not found');
      }
      case 'tools/list':
        return reply({ id, result: { tools: [...scene.list(), (({ run, ...t }) => t)(modelingSkillTool)] } });
      case 'tools/call': {
        if (typeof params?.name !== 'string') return error(id, -32602, 'tools/call needs a tool name');
        if (params.name === modelingSkillTool.name) {
          try {
            return reply({ id, result: { content: [{ type: 'text', text: modelingSkillTool.run(params.arguments ?? {}).text }] } });
          } catch (e) {
            return reply({ id, result: { content: [{ type: 'text', text: e.message }], isError: true } });
          }
        }
        const out = scene.call(params.name, params.arguments ?? {});
        return reply({ id, result: { content: [{ type: 'text', text: out.text }], ...(out.isError ? { isError: true } : {}) } });
      }
      default:
        return error(id, -32601, `method not found: ${method}`);
    }
  };

  const rl = createInterface({ input });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let req;
    try {
      req = JSON.parse(line);
    } catch {
      return error(null, -32700, 'parse error');
    }
    if (Array.isArray(req) || typeof req !== 'object' || req === null || typeof req.method !== 'string') {
      return error(req?.id ?? null, -32600, 'invalid request');
    }
    try {
      handle(req);
    } catch (e) {
      console.error('3draft-mcp:', e);
      if (req.id !== undefined && req.id !== null) error(req.id, -32603, 'internal error');
    }
  });
  rl.on('close', () => liveServer?.close());
  return rl;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.error(`spider-paint MCP server (3Draft ${version}) ready on stdio`);
  serve();
}
