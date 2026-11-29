// (copied from 3Draft app/story.js by scripts/sync.mjs: change it there)
/** Spider Build v2 (story files, .build.json): dependency-free, shared by the browser and Node authoring tools.
 * The viewer imports it (story mode). Its spec, schema
 * and authoring notes: src/spider-build/spider-build-v2.md. */
export const FORMAT = 'spider-build-tutorial';
export const VERSION = 2;
const copy = value => structuredClone(value);
const pose = (eye, target) => {
  const d = target.map((v, i) => v - eye[i]);
  return {eye, yaw: Math.atan2(d[0], -d[2]) * 180 / Math.PI,
    pitch: -Math.atan2(d[1], Math.hypot(d[0], d[2])) * 180 / Math.PI};
};

/** Upgrade legacy logs without altering their recorded commands or geometry. */
export function migrateV1(old) {
  if (old?.format !== FORMAT || old.version !== 1) throw Error('Expected a version 1 Spider build log.');
  const meshes = {}, meshIds = new Map(), steps = [], cues = [], frames = [], chapters = [];
  const isLark = /^LARK/i.test(old.shortTitle ?? old.title ?? '');
  const intern = mesh => {
    const key = JSON.stringify(mesh);
    if (!meshIds.has(key)) {
      const id = `mesh-${String(meshIds.size + 1).padStart(6, '0')}`;
      meshIds.set(key, id); meshes[id] = copy(mesh);
    }
    return meshIds.get(key);
  };
  const chapterByStart = new Map(old.chapters.map(c => [c.start, c]));
  let time = 0;
  for (const [i, event] of old.events.entries()) {
    const chapter = chapterByStart.get(i);
    if (chapter) {
      if (i) time += 1500;
      chapters.push({id: `chapter-${chapter.id}`, title: chapter.title, startMs: time, endMs: 0});
      cues.push({id: `chapter-text-${chapter.id}`, channel: 'chapter', language: old.language ?? 'en',
        startMs: time, endMs: 0, text: chapter.text});
      if (chapter.camera) {
        const c = chapter.camera, target = c.target ?? [0, 2, 0];
        // Preserve the original player's framing, including its distance adjustment.
        frames.push({id: `camera-${chapter.id}`, timeMs: time, transition: 'cut',
          pose: {eye: c.eye.map((v, k) => target[k] + (v - target[k]) * (isLark ? (chapter.id >= 15 ? 1.12 : 1.3) : 1)), yaw: c.yaw, pitch: c.pitch}});
      }
    }
    time += event.duration ?? 650;
    steps.push({id: `build-${String(i + 1).padStart(6, '0')}`, timeMs: time,
      command: {tool: event.method, args: copy(event.args)},
      changes: event.after ? [{type: 'put', object: {name: event.after.name, meshRef: intern(event.after.mesh)}}] :
        event.method === 'remove' ? [{type: 'remove', name: event.name}] : [],
      provenance: {source: event.source ?? 'spider-paint MCP', ...(event.executedAt ? {executedAt: event.executedAt} : {})}});
    cues.push({id: `operation-text-${i + 1}`, channel: 'operation', language: old.language ?? 'en',
      startMs: time, endMs: 0, text: event.label ?? event.method});
  }
  const durationMs = time + 1500;
  for (let i = 0; i < chapters.length; i++) chapters[i].endMs = chapters[i + 1]?.startMs ?? durationMs;
  for (const channel of ['chapter', 'operation']) {
    const group = cues.filter(c => c.channel === channel);
    group.forEach((cue, i) => {cue.endMs = group[i + 1]?.startMs ?? durationMs;});
  }
  const presets = {
    cutaway: old.cutawayCamera ? {eye: copy(old.cutawayCamera.eye), yaw: old.cutawayCamera.yaw, pitch: old.cutawayCamera.pitch} : pose([-10.4, 10, 13], [0, 2, 0]),
    hangar: pose([10, 13, -21], [0, 3.2, -10.2]),
    quarters: pose([-8.5, 10.5, .5], [0, 2.7, -4.8])
  };
  const extended = isLark && old.chapters.find(c => c.id === 15);
  const availableFromMs = extended ? chapters.find(c => c.id === 'chapter-15').startMs : durationMs;
  const doc = {
    $schema: './spider-build-v2.schema.json', format: FORMAT, version: VERSION,
    metadata: {id: old.id ?? ((old.shortTitle ?? old.title ?? 'build').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'build'), title: old.title, shortTitle: old.shortTitle ?? old.title, language: old.language ?? 'en', units: old.units ?? 'metres',
      ...(old.createdAt ? {createdAt: old.createdAt} : {}), ...(old.finishedAt ? {finishedAt: old.finishedAt} : {})},
    timeline: {timeUnit: 'ms', durationMs},
    assets: {meshes, audio: {}}, scene: {palette: copy(old.palette ?? []), objects: []}, chapters,
    tracks: {
      construction: {steps},
      camera: {initialPose: frames[0]?.pose ?? pose([8, 6, 10], [0, 2, 0]), keyframes: frames, presets},
      narration: {cues: cues.sort((a, b) => a.startMs - b.startMs)}
    },
    presentation: {cutaway: {excludePrefixes: copy(old.cutawayPrefixes ?? []), cameraPreset: 'cutaway'}, views: extended ? [
      {id: 'hangar', title: 'Hangar', cameraPreset: 'hangar', availableFromMs,
        includePrefixes: ['hangar/', 'extension/structure/hangar-', 'extension/interior/hangar-floor', 'extension/shell/hangar-'],
        excludePrefixes: ['hangar/ramp/', 'hangar/gate/leaf-']},
      {id: 'quarters', title: 'Crew quarters', cameraPreset: 'quarters', availableFromMs,
        includePrefixes: ['extension/interior/', 'interior/oxygen-', 'extension/shell/crew-'],
        excludePrefixes: ['extension/interior/hangar-floor']}
    ] : []},
    ...(old.final ? {result: copy(old.final)} : {})
  };
  validateBuildDocument(doc);
  return doc;
}

export function normalizeBuildDocument(doc) {
  if (doc?.version === 1) return migrateV1(doc);
  validateBuildDocument(doc);
  return doc;
}

/** Semantic checks supplement the published JSON Schema; throws a path-specific error. */
export function validateBuildDocument(doc) {
  const fail = (path, message) => {throw Error(`${path}: ${message}`);};
  const object = (v, path) => {if (!v || typeof v !== 'object' || Array.isArray(v)) fail(path, 'expected an object');};
  const array = (v, path) => {if (!Array.isArray(v)) fail(path, 'expected an array');};
  const string = (v, path) => {if (typeof v !== 'string' || !v.length) fail(path, 'expected a nonempty string');};
  const finite = (v, path) => {if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, 'expected a finite number');};
  const keys = (v, allowed, path) => {object(v, path); for (const k of Object.keys(v)) if (!allowed.includes(k)) fail(`${path}.${k}`, 'unknown field');};
  object(doc, '$');
  keys(doc, ['$schema','format','version','metadata','timeline','assets','scene','chapters','tracks','presentation','result'], '$');
  if (doc.format !== FORMAT || doc.version !== VERSION) fail('$', 'unsupported Spider build format/version');
  if (doc.$schema !== undefined) string(doc.$schema, '$schema');
  if (doc.result !== undefined) object(doc.result, 'result');
  keys(doc.metadata, ['id','title','shortTitle','language','units','createdAt','finishedAt'], 'metadata');
  for (const k of ['id','title','language','units']) string(doc.metadata[k], `metadata.${k}`);
  if (doc.metadata.units !== 'metres') fail('metadata.units', 'v2 uses metres');
  if (doc.metadata.shortTitle !== undefined) string(doc.metadata.shortTitle, 'metadata.shortTitle');
  for (const k of ['createdAt','finishedAt']) if (doc.metadata[k] !== undefined && (typeof doc.metadata[k] !== 'string' || !Number.isFinite(Date.parse(doc.metadata[k])))) fail(`metadata.${k}`, 'expected an ISO date-time');
  keys(doc.timeline, ['timeUnit','durationMs'], 'timeline');
  if (doc.timeline.timeUnit !== 'ms') fail('timeline.timeUnit', 'expected ms');
  const duration = doc.timeline.durationMs;
  finite(duration, 'timeline.durationMs');
  if (duration < 0) fail('timeline.durationMs', 'must be nonnegative');
  const time = (v, path) => {finite(v, path); if (v < 0 || v > duration) fail(path, 'outside timeline');};
  const vec = (v, path) => {array(v, path); if (v.length !== 3) fail(path, 'expected three coordinates'); v.forEach((x, i) => finite(x, `${path}[${i}]`));};
  const camera = (v, path) => {
    keys(v, ['eye','yaw','pitch','roll','fov'], path); vec(v.eye, `${path}.eye`); finite(v.yaw, `${path}.yaw`); finite(v.pitch, `${path}.pitch`);
    if (v.pitch < -90 || v.pitch > 90) fail(path, 'pitch must be between -90 and 90');
    if (v.roll !== undefined) finite(v.roll, `${path}.roll`);
    if (v.fov !== undefined) {finite(v.fov, `${path}.fov`); if (v.fov < 5 || v.fov > 150) fail(path, 'fov must be between 5 and 150 degrees');}
  };
  const unique = (items, path) => {array(items, path); const ids = new Set(); for (const item of items) {object(item,path); string(item.id, `${path}.id`); if (ids.has(item.id)) fail(path, `duplicate id ${item.id}`); ids.add(item.id);}};
  const ordered = (items, field, path) => {let previous = -1; for (const item of items) {time(item[field], `${path}.${field}`); if (item[field] < previous) fail(path, 'times must be nondecreasing'); previous = item[field];}};
  keys(doc.assets, ['meshes','audio'], 'assets'); object(doc.assets.meshes, 'assets.meshes'); object(doc.assets.audio, 'assets.audio');
  keys(doc.scene, ['palette','objects','environment'], 'scene'); array(doc.scene.palette, 'scene.palette'); array(doc.scene.objects, 'scene.objects');
  const materials = new Set();
  for (const material of doc.scene.palette) {
    object(material, 'scene.palette'); string(material.name, 'scene.palette.name');
    if (materials.has(material.name)) fail('scene.palette', `duplicate material ${material.name}`);
    materials.add(material.name);
    if (material.color !== undefined) string(material.color, 'scene.palette.color');
    for (const k of ['metal','rough','emit','soft']) if (material[k] !== undefined) finite(material[k], `scene.palette.${k}`);
    if (material.alpha !== undefined) {finite(material.alpha, 'scene.palette.alpha'); if (material.alpha < 0 || material.alpha > 1) fail('scene.palette.alpha', 'outside 0..1');}
  }
  for (const [id, mesh] of Object.entries(doc.assets.meshes)) {
    const path = `assets.meshes.${id}`;
    keys(mesh, ['positions','faces'], path); array(mesh.positions, `${path}.positions`); array(mesh.faces, `${path}.faces`);
    mesh.positions.forEach((v, i) => vec(v, `${path}.positions[${i}]`));
    for (const face of mesh.faces) {
      keys(face, ['v','color','mat'], path); array(face.v, `${path}.faces.v`);
      if (face.v.length < 3 || face.v.some(v => !Number.isInteger(v) || v < 0 || v >= mesh.positions.length)) fail(path, 'invalid face vertex indices');
      if (face.color !== undefined) string(face.color, `${path}.faces.color`);
      if (face.mat !== undefined && !materials.has(face.mat)) fail(path, `unknown material ${face.mat}`);
    }
  }
  for (const [id, asset] of Object.entries(doc.assets.audio)) {
    keys(asset, ['uri','mimeType'], `assets.audio.${id}`); string(asset.uri, `assets.audio.${id}.uri`); string(asset.mimeType, `assets.audio.${id}.mimeType`);
    if (!/^(?:https?:|data:audio\/|[^:/?#]+(?:\/|$))/.test(asset.uri) || /^(?:javascript|file):/i.test(asset.uri)) fail(`assets.audio.${id}.uri`, 'expected relative, HTTP(S), or audio data URI');
  }
  const names = new Set();
  const obj = (o, path) => {keys(o, ['name','meshRef'], path); string(o.name, `${path}.name`); string(o.meshRef, `${path}.meshRef`); if (!Object.hasOwn(doc.assets.meshes, o.meshRef)) fail(path, `unknown mesh ${o.meshRef}`);};
  for (const o of doc.scene.objects) {obj(o, 'scene.objects'); if (names.has(o.name)) fail('scene.objects', `duplicate object ${o.name}`); names.add(o.name);}
  keys(doc.tracks, ['construction','camera','narration','animation'], 'tracks');
  keys(doc.tracks.construction, ['steps'], 'tracks.construction');
  const steps = doc.tracks.construction.steps;
  unique(steps, 'construction.steps'); ordered(steps, 'timeMs', 'construction.steps');
  for (const s of steps) {
    keys(s, ['id','timeMs','command','changes','provenance'], `construction.${s.id}`);
    keys(s.command, ['tool','args'], `construction.${s.id}.command`); string(s.command.tool, 'command.tool'); object(s.command.args, 'command.args');
    if (s.provenance !== undefined) {
      keys(s.provenance,['source','executedAt'],'provenance'); string(s.provenance.source,'provenance.source');
      if (s.provenance.executedAt !== undefined && (typeof s.provenance.executedAt !== 'string' || !Number.isFinite(Date.parse(s.provenance.executedAt)))) fail('provenance.executedAt', 'expected an ISO date-time');
    }
    array(s.changes, 'changes');
    if (!s.changes.length) fail(s.id, 'must record at least one resulting change');
    for (const c of s.changes) {
      if (c.type === 'put') {keys(c, ['type','object'], s.id); obj(c.object, s.id); names.add(c.object.name);}
      else if (c.type === 'remove') {keys(c, ['type','name'], s.id); string(c.name, s.id); if (!names.delete(c.name)) fail(s.id, `cannot remove missing object ${c.name}`);}
      else fail(s.id, 'unknown change type');
    }
  }
  if (doc.scene.environment !== undefined) {
    const env = doc.scene.environment;
    keys(env, ['format','version','name','prototypes','objects','cloud','view','vehicle'], 'scene.environment');
    if (env.format !== '3draft-scene' || ![1,2].includes(env.version)) fail('scene.environment', 'expected a native 3Draft scene');
    object(env.prototypes ?? {}, 'environment.prototypes'); array(env.objects, 'environment.objects');
    const envNames = new Set(), allNames = new Set(doc.scene.objects.map(o=>o.name));
    for(const s of steps)for(const c of s.changes)if(c.type==='put')allNames.add(c.object.name);
    for (const o of env.objects) {
      object(o, 'environment.objects'); string(o.name, 'environment.object.name');
      if (envNames.has(o.name) || allNames.has(o.name)) fail('environment.objects', `duplicate object ${o.name}`); envNames.add(o.name);
      if (o.proto) {
        if (!Object.hasOwn(env.prototypes ?? {}, o.proto)) fail('environment.objects', `unknown prototype ${o.proto}`);
        vec(o.at, 'environment.object.at');
        if (typeof o.scale === 'number') {finite(o.scale, 'environment.object.scale'); if (o.scale <= 0) fail(o.name, 'scale must be positive');}
        else {object(o.scale, 'environment.object.scale'); for (const s of Object.values(o.scale)) {finite(s,o.name); if(s<=0)fail(o.name,'scale must be positive');}}
        for (const mat of Object.values(o.mats ?? {})) if (!materials.has(mat)) fail(o.name, `unknown material ${mat}`);
      } else if (!o.mesh) fail(o.name, 'expected mesh or prototype');
    }
    for (const [id, proto] of Object.entries(env.prototypes ?? {})) {
      array(proto.lods, `environment.prototypes.${id}.lods`); if (!proto.lods.length) fail(id, 'prototype needs a LOD');
      for (const mesh of proto.lods) {
        array(mesh.positions, id); array(mesh.faces, id); mesh.positions.forEach(p => vec(p,id));
        for (const f of mesh.faces) if (!Array.isArray(f.v) || f.v.length < 3 || f.v.some(i => !Number.isInteger(i) || i < 0 || i >= mesh.positions.length)) fail(id, 'invalid prototype face');
      }
    }
    if (env.cloud) {
      const c=env.cloud; object(c,'environment.cloud'); finite(c.unit,'environment.cloud.unit');
      if (c.unit <= 0 || !Number.isInteger(c.n) || c.n < 0) fail('environment.cloud','invalid point count or unit');
      for (const [k,n] of [['p',c.n*3],['r',c.n],['c',c.n],['l',c.n]]) {
        array(c[k],`environment.cloud.${k}`); if(c[k].length!==n)fail(k,'cloud array length mismatch'); c[k].forEach(v=>finite(v,k));
      }
    }
  }
  if (doc.tracks.animation !== undefined) {
    const a=doc.tracks.animation;
    keys(a,['timesMs','channels','bindings'],'tracks.animation'); array(a.timesMs,'animation.timesMs');
    if (!a.timesMs.length || a.timesMs[0]!==0) fail('animation.timesMs','must start at time zero');
    let previous=-1; for(const t of a.timesMs){time(t,'animation.timesMs');if(t<=previous)fail('animation.timesMs','must be strictly increasing');previous=t;}
    unique(a.channels,'animation.channels'); if(a.channels.length>64)fail('animation.channels','GPU supports at most 64 channels');
    for(const ch of a.channels){
      keys(ch,['id','matrices','emission'],ch.id);array(ch.matrices,ch.id);if(ch.matrices.length!==a.timesMs.length)fail(ch.id,'matrix count must match timeline');
      for(const m of ch.matrices){array(m,ch.id);if(m.length!==12)fail(ch.id,'expected a 3x4 affine matrix');m.forEach(v=>finite(v,ch.id));}
      if(ch.emission!==undefined){array(ch.emission,ch.id);if(ch.emission.length!==a.timesMs.length)fail(ch.id,'emission count must match timeline');for(const e of ch.emission){finite(e,ch.id);if(e<0)fail(ch.id,'negative emission');}}
    }
    const channels=new Set(a.channels.map(c=>c.id)),known=new Map(doc.scene.objects.map(o=>[o.name,o]));
    for(const s of steps)for(const c of s.changes)if(c.type==='put')known.set(c.object.name,c.object);
    array(a.bindings,'animation.bindings');const bound=new Set();
    for(const b of a.bindings){
      keys(b,['object','channel','weights'],'animation.binding');string(b.object,'animation.binding.object');
      if(!known.has(b.object)||bound.has(b.object))fail(b.object,'missing or duplicate animated object');bound.add(b.object);
      if((b.channel!==undefined)===(b.weights!==undefined))fail(b.object,'use exactly one rigid channel or skin weights');
      if(b.channel!==undefined){if(!channels.has(b.channel))fail(b.object,'unknown animation channel');}
      else {
        array(b.weights,b.object);const mesh=doc.assets.meshes[known.get(b.object).meshRef];
        if(b.weights.length!==mesh.positions.length)fail(b.object,'weight count must match vertices');
        for(const s of steps)for(const c of s.changes)if(c.type==='put'&&c.object.name===b.object&&doc.assets.meshes[c.object.meshRef].positions.length!==b.weights.length)fail(b.object,'skin topology changes during construction');
        for(const w of b.weights){array(w,b.object);if(!w.length||w.length>4)fail(b.object,'expected one to four influences');let sum=0;
          for(const pair of w){array(pair,b.object);if(pair.length!==2||!channels.has(pair[0]))fail(b.object,'unknown skin channel');finite(pair[1],b.object);if(pair[1]<0)fail(b.object,'negative skin weight');sum+=pair[1];}
          if(Math.abs(sum-1)>.001)fail(b.object,'skin weights must sum to one');
        }
      }
    }
  }
  const cam = doc.tracks.camera;
  keys(cam, ['initialPose','keyframes','presets'], 'tracks.camera'); camera(cam.initialPose, 'camera.initialPose');
  unique(cam.keyframes, 'camera.keyframes'); ordered(cam.keyframes, 'timeMs', 'camera.keyframes'); object(cam.presets, 'camera.presets');
  let prev = -1;
  for (const f of cam.keyframes) {
    keys(f, ['id','timeMs','pose','transition'], f.id); camera(f.pose, f.id);
    if (f.timeMs <= prev) fail(f.id, 'camera times must be strictly increasing'); prev = f.timeMs;
    if (!['cut','linear','smoothstep'].includes(f.transition)) fail(f.id, 'unknown camera transition');
  }
  for (const [id, p] of Object.entries(cam.presets)) camera(p, `camera.presets.${id}`);
  keys(doc.tracks.narration, ['cues'], 'tracks.narration');
  const cues = doc.tracks.narration.cues;
  unique(cues, 'narration.cues'); ordered(cues, 'startMs', 'narration.cues');
  for (const c of cues) {
    keys(c, ['id','startMs','endMs','channel','language','text','audio'], c.id);
    time(c.endMs, `${c.id}.endMs`); if (c.endMs <= c.startMs) fail(c.id, 'cue end must follow start');
    if (!['chapter','operation','voiceover'].includes(c.channel)) fail(c.id, 'unknown narration channel');
    string(c.language, `${c.id}.language`);
    if (c.text !== undefined) string(c.text, `${c.id}.text`);
    if (!c.text && !c.audio) fail(c.id, 'expected text or audio');
    if (c.audio) {
      keys(c.audio, ['assetId','offsetMs','volume'], `${c.id}.audio`);
      if (!Object.hasOwn(doc.assets.audio, c.audio.assetId)) fail(c.id, `unknown audio asset ${c.audio.assetId}`);
      if (c.audio.offsetMs !== undefined) {finite(c.audio.offsetMs, c.id); if (c.audio.offsetMs < 0) fail(c.id, 'negative audio offset');}
      if (c.audio.volume !== undefined) {finite(c.audio.volume, c.id); if (c.audio.volume < 0 || c.audio.volume > 1) fail(c.id, 'audio volume outside 0..1');}
    }
  }
  unique(doc.chapters, 'chapters'); ordered(doc.chapters, 'startMs', 'chapters');
  let chapterEnd = 0;
  for (const c of doc.chapters) {
    keys(c, ['id','title','startMs','endMs'], c.id); string(c.title, c.id); time(c.endMs, c.id);
    if (c.startMs < chapterEnd || c.endMs <= c.startMs) fail(c.id, 'overlapping or empty chapter'); chapterEnd = c.endMs;
  }
  if (doc.presentation) {
    keys(doc.presentation, ['cutaway','views','background'], 'presentation');
    if (doc.presentation.background !== undefined && !(doc.presentation.background === 'transparent' || /^#[0-9a-f]{6}$/i.test(doc.presentation.background))) fail('presentation.background', 'expected "transparent" or a #rrggbb colour');
    const preset = v => {if (!Object.hasOwn(cam.presets, v)) fail('presentation', `unknown camera preset ${v}`);};
    const prefixes = (v, path) => {array(v,path); v.forEach(x => string(x,path));};
    if (doc.presentation.cutaway) {const v=doc.presentation.cutaway; keys(v,['excludePrefixes','cameraPreset'],'presentation.cutaway'); preset(v.cameraPreset); prefixes(v.excludePrefixes,'cutaway.excludePrefixes');}
    unique(doc.presentation.views ?? [], 'presentation.views');
    for (const v of doc.presentation.views ?? []) {
      keys(v, ['id','title','cameraPreset','availableFromMs','includePrefixes','excludePrefixes'], v.id);
      string(v.title,v.id); preset(v.cameraPreset); time(v.availableFromMs,v.id);
      prefixes(v.includePrefixes,`${v.id}.includePrefixes`); prefixes(v.excludePrefixes,`${v.id}.excludePrefixes`);
    }
  }
  return doc;
}

/** Count all steps at or before the playhead; equal times use serialized array order. */
export function constructionIndexAtTime(doc, timeMs) {
  const steps = doc.tracks.construction.steps;
  let lo = 0, hi = steps.length;
  while (lo < hi) {const mid = (lo + hi) >>> 1; if (steps[mid].timeMs <= timeMs) lo = mid + 1; else hi = mid;}
  return lo;
}
export function constructionAt(doc, timeMs) {
  const map = new Map(doc.scene.objects.map(o => [o.name, o]));
  const end = constructionIndexAtTime(doc, timeMs);
  for (let i = 0; i < end; i++) for (const c of doc.tracks.construction.steps[i].changes) {
    if (c.type === 'put') map.set(c.object.name, c.object); else map.delete(c.name);
  }
  // Returned snapshots are independent: a viewer/editor cannot mutate saved assets.
  return copy([...map.values()].map(o => ({name: o.name, mesh: doc.assets.meshes[o.meshRef]})));
}
export function cameraAt(doc, timeMs) {
  let previous = {timeMs: 0, pose: doc.tracks.camera.initialPose};
  for (const next of doc.tracks.camera.keyframes) {
    if (next.timeMs <= timeMs) {previous = next; continue;}
    if (next.transition === 'cut' || timeMs <= previous.timeMs) return copy(previous.pose);
    let t = Math.max(0, Math.min(1, (timeMs - previous.timeMs) / (next.timeMs - previous.timeMs)));
    if (next.transition === 'smoothstep') t = t * t * (3 - 2 * t);
    const a = previous.pose, b = next.pose, yawDelta = ((b.yaw - a.yaw + 180) % 360 + 360) % 360 - 180;
    return {eye: a.eye.map((v, i) => v + (b.eye[i] - v) * t), yaw: a.yaw + yawDelta * t, pitch: a.pitch + (b.pitch - a.pitch) * t,
      ...((a.roll!==undefined||b.roll!==undefined)?{roll:(a.roll??0)+((b.roll??0)-(a.roll??0))*t}:{}),
      ...((a.fov!==undefined||b.fov!==undefined)?{fov:(a.fov??b.fov)+((b.fov??a.fov)-(a.fov??b.fov))*t}:{})};
  }
  return copy(previous.pose);
}
export function narrationAt(doc, timeMs) {
  return doc.tracks.narration.cues.filter(c => c.startMs <= timeMs && timeMs < c.endMs);
}

/** GPU-ready affine channels. Adjacent captured poses blend at the shared animation clock. */
export function animationAt(doc,timeMs,out,emission) {
  const a=doc.tracks.animation;if(!a)return null;
  out??=new Float32Array(64*12);
  let lo=0,hi=a.timesMs.length;
  while(lo<hi){const m=(lo+hi)>>>1;if(a.timesMs[m]<=timeMs)lo=m+1;else hi=m;}
  const i=Math.max(0,lo-1),j=Math.min(i+1,a.timesMs.length-1);
  const t=i===j?0:Math.max(0,Math.min(1,(timeMs-a.timesMs[i])/(a.timesMs[j]-a.timesMs[i])));
  a.channels.forEach((c,k)=>{for(let n=0;n<12;n++)out[k*12+n]=c.matrices[i][n]+(c.matrices[j][n]-c.matrices[i][n])*t;});
  if(emission){emission.fill(1);a.channels.forEach((c,k)=>{if(c.emission)emission[k]=c.emission[i]+(c.emission[j]-c.emission[i])*t;});}
  return out;
}
/** Bind geometry and weights are uploaded once. Only `bones` changes during playback. */
export function animationSkin(doc,objects) {
  const a=doc.tracks.animation;if(!a)return null;
  const channels=new Map(a.channels.map((c,i)=>[c.id,i])),bindings=new Map(a.bindings.map(b=>[b.object,b]));
  const meshes=[],weights=[],names=new Set();
  for(const o of objects){const b=bindings.get(o.name);if(!b)continue;names.add(o.name);meshes.push(o.mesh);
    weights.push(b.channel!==undefined?o.mesh.positions.map(()=>[[channels.get(b.channel),1]]):b.weights.map(w=>w.map(([id,v])=>[channels.get(id),v])));
  }
  return {meshes,weights,names,bones:new Float32Array(64*12),emission:new Float32Array(64).fill(1)};
}
/** CPU projection for editable snapshots, leaving story mode, and non-GPU rendering. */
export function sceneAt(doc,timeMs) {
  const objects=constructionAt(doc,timeMs),skin=animationSkin(doc,objects);
  if(!skin)return objects;
  animationAt(doc,timeMs,skin.bones);let m=0;
  const flexible=new Set(doc.tracks.animation.bindings.filter(b=>b.weights).map(b=>b.object));
  for(const o of objects){if(!skin.names.has(o.name))continue;const weights=skin.weights[m++];
    o.mesh.positions=o.mesh.positions.map((p,i)=>{const q=[0,0,0];for(const [j,w] of weights[i])for(let r=0;r<3;r++)q[r]+=w*(skin.bones[j*12+r*4]*p[0]+skin.bones[j*12+r*4+1]*p[1]+skin.bones[j*12+r*4+2]*p[2]+skin.bones[j*12+r*4+3]);return q;});
    if(flexible.has(o.name))o.mesh.faces=o.mesh.faces.flatMap(f=>f.v.slice(1,-1).map((v,i)=>({...f,v:[f.v[0],v,f.v[i+2]]})));
  }
  return objects;
}
