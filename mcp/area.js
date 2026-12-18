// The area tool on the MCP server: a real place as a model (src/area/area.js, the same code as the editor's /area). The model
// is made here once to see what is there (buildings, roads, the terrain's grid and size), and the answer links the editor
// with ?area=<the box>: the browser makes the same model again from the same open data (it is too big for a link or for the
// workshop's steps: a 2 km area is tens of thousands of faces).

import { parseArea, nominatim, buildArea, areaStats, levelOf, centreOf, RES, MAX_SIDE } from '../src/area/area.js';
import { buildInfo } from './build-info.js';

const UA = `spider-paint/${buildInfo.version} (+https://github.com/Pengeszikra/spider-paint)`;
let fetchFn = (...a) => globalThis.fetch(...a);
/** Tests: answer the downloads from elsewhere. */
export const useAreaFetch = (f) => void (fetchFn = f);

const f5 = (v) => Math.round(v * 1e5) / 1e5;

export const areaTool = {
  name: 'area',
  description: `A real place as a 3D model, without AI, from open data: its terrain (Copernicus DEM GLO-30, ~30 m), its roads and its buildings (OpenStreetMap; heights from the tags), in metres (X east, Y up, Z south), cut into 500 m tiles; the same as the editor's /area. place: "Pomáz 2km", "47.6475 19.002 3km" (latitude longitude size) or "47.62 18.95 47.67 19.05" (south west north east); at most ${MAX_SIDE / 1000} km a side. res 1 … ${RES.length} (the terrain grid: 50, 25, 12, 8, 5, 3 m; 2 the default). The model is made here to report what is there (buildings, roads, triangles, the sources and licences); open_url opens the editor that makes the same model from the same data (it is too big for a link or the workshop's steps). Credit: © OpenStreetMap contributors (ODbL), Copernicus WorldDEM-30.`,
  inputSchema: {
    type: 'object',
    properties: {
      place: { type: 'string', description: 'a place name with an optional size (Pomáz 2km), a point with a size (47.6475 19.002 3km), or a box (south west north east)' },
      res: { type: 'integer', minimum: 1, maximum: RES.length, description: 'the terrain grid: 1 (50 m) … 6 (3 m); default 2 (25 m)' },
      check: { type: 'boolean', description: 'false: only find the box and give the link, without making the model here (faster; no counts)' },
    },
    required: ['place'],
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
  run: async (a, ctx) => {
    if (typeof a.place !== 'string' || !a.place.trim()) throw new Error('place: "Pomáz 2km", "47.6475 19.002 3km" or "south west north east"');
    const words = `${a.place.trim()}${a.res ? ` res ${a.res}` : ''}`;
    const r = await parseArea(words, { find: nominatim(fetchFn, UA) });
    const level = levelOf(r);
    // the link carries the box itself (the browser asks Nominatim nothing, and gets the same box), and the label
    const box = `${f5(r.s)} ${f5(r.w)} ${f5(r.n)} ${f5(r.e)} res ${level}`;
    const open_url = `${ctx.origin}/?area=${encodeURIComponent(box)}&name=${encodeURIComponent(r.label)}`;
    const [lat, lon] = centreOf(r);
    const out = { place: r.label, box: { south: f5(r.s), west: f5(r.w), north: f5(r.n), east: f5(r.e) }, centre: [f5(lat), f5(lon)], res: level, open_url };
    if (a.check === false) return { ...out, note: 'not made here (check: false); the editor makes it from the link' };
    const steps = [];
    const { scene, said } = await buildArea(r, { fetch: fetchFn, ua: UA, onStep: (s) => steps.push(s), made: `spider-paint MCP area ${buildInfo.version}` });
    const m = scene.metadata, st = areaStats(scene);
    return {
      ...out,
      buildings: m.buildings,
      roads: m.roads,
      roadCentrelineMetres: m.roadCentrelineMetres,
      terrain: m.terrain,
      terrainGridMetres: m.terrainGridMetres,
      objects: st.objects,
      faces: st.faces,
      triangles: st.triangles,
      sources: [m.source, m.license, ...(m.terrainNotice ? ['Copernicus WorldDEM-30 (terrainNotice in the scene file)'] : [])],
      ...(said ? { note: said.trim().replace(/^\(|\)$/g, '') } : {}),
      hint: 'give the user open_url: the editor makes this model (U brings back the scene before); /w name.3draft or Ctrl+S saves it',
    };
  },
};
