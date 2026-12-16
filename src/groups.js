// Groups: a tree of named groups over the scene's objects. Pure code, no DOM, shared by the editor (index.html) and the
// MCP model (mcp/scene.js), so a key, the pointer and an MCP step all resolve a group the same way.
//
// The tree is stored on the objects alone: `group` is the PATH of the groups an object is in, outermost first, joined with
// '/' ("room/table": the object is in the group table, which is in the group room). So there is one source of truth: a group
// exists while an object names it, there are no empty or dangling groups, and a scene file written before groups could nest
// (one name, no '/') reads as it always did. A group's own name is one segment; it never holds a '/'.
//
// A UNIT is what one command takes: at the top of the scene a whole outermost group, or an object that is in no group. Inside
// an entered group (`scope`, its path) the units are that group's own objects and the groups directly in it.

export const GROUP_SEP = '/';

/** The path of a `group` value: ['room', 'table'] of 'room/table'; [] of none. */
export const groupPath = (g) => (typeof g === 'string' && g ? g.split(GROUP_SEP).filter(Boolean) : []);

/** The `group` value of a path (undefined of the empty one, so it can be spread away). */
export const groupJoin = (path) => (path.length ? path.join(GROUP_SEP) : undefined);

/** The innermost group of a `group` value (the one the object is directly in), or null. */
export const groupLeaf = (g) => groupPath(g).at(-1) ?? null;

const startsWith = (path, head) => head.length <= path.length && head.every((s, i) => path[i] === s);

/** Is this `group` value inside the group `path` (itself or deeper)? Every object is inside the empty path. */
export const inGroup = (g, path) => startsWith(groupPath(g), typeof path === 'string' ? groupPath(path) : path);

/**
 * The unit of a `group` value seen from inside the group `scope` (a path): the path (joined) of the group that is one unit
 * there, or null when the object is a unit by itself. Inside scope that is the group directly in scope; outside it, the
 * outermost group that does not hold scope (seen from room/table, a thing in room/chair/leg is the unit room/chair, a thing
 * directly in room is its own unit).
 */
export const unitKey = (g, scope = []) => {
  const p = groupPath(g);
  let c = 0;
  while (c < p.length && c < scope.length && p[c] === scope[c]) c++;
  return p.length > c ? p.slice(0, c + 1).join(GROUP_SEP) : null;
};

/** A name a group may have: a non-empty string without the separator. */
export const validGroupName = (n) => typeof n === 'string' && n.trim().length > 0 && n.length <= 64 && !n.includes(GROUP_SEP);

/** Every group name used by these `group` values. */
export const groupNames = (values) => {
  const out = new Set();
  for (const g of values) for (const s of groupPath(g)) out.add(s);
  return out;
};

/** The path of the group named `name` (the first one found), or null. */
export const groupPathOf = (values, name) => {
  for (const g of values) {
    const p = groupPath(g);
    const i = p.indexOf(name);
    if (i >= 0) return p.slice(0, i + 1);
  }
  return null;
};

/** A name no group (and none of `taken`) has yet: base-1, base-2, … */
export const freshGroup = (taken, base = 'group') => {
  for (let n = 1; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
};

/** Grouping: the `group` value of a unit of `scope` once the new group `name` (made in scope) takes it in. */
export const groupInto = (g, scope, name) => {
  const p = groupPath(g);
  return groupJoin([...scope, name, ...(startsWith(p, scope) ? p.slice(scope.length) : [])]);
};

/** Ungrouping: the `group` value without the group `path` (its members move up one level; inner groups stay groups). */
export const groupWithout = (g, path) => {
  const p = groupPath(g);
  const at = typeof path === 'string' ? groupPath(path) : path;
  return startsWith(p, at) && at.length ? groupJoin([...p.slice(0, at.length - 1), ...p.slice(at.length)]) : g;
};

/** Renaming: every group named `from` becomes `to`. */
export const groupRenamed = (g, from, to) => groupJoin(groupPath(g).map((s) => (s === from ? to : s)));

/**
 * Copying the group `path`: the `group` value of a copy of one of its members. The copied group and every group in it get a
 * new name from `rename(old)`; the groups it lies in are kept, so the copy is a sibling of the original.
 */
export const groupCopied = (g, path, rename) => {
  const p = groupPath(g);
  const at = typeof path === 'string' ? groupPath(path) : path;
  if (!at.length || !startsWith(p, at)) return g;
  return groupJoin([...p.slice(0, at.length - 1), ...p.slice(at.length - 1).map(rename)]);
};

/**
 * The tree of [{ name, group }]: { objects: [names not in a group], groups: [{ name, path, objects, groups }] }, groups in
 * the order they first appear.
 */
export const groupTree = (objects) => {
  const root = { objects: [], groups: [] };
  for (const o of objects) {
    let node = root;
    const p = groupPath(o.group);
    p.forEach((s, i) => {
      let next = node.groups.find((x) => x.name === s);
      if (!next) node.groups.push((next = { name: s, path: p.slice(0, i + 1).join(GROUP_SEP), objects: [], groups: [] }));
      node = next;
    });
    node.objects.push(o.name);
  }
  return root;
};

/** [{ name, group }] as the joints' `carried` wants them: every object's group is its unit seen from `scope`. */
export const unitsFor = (objects, scope = []) => objects.map((o) => ({ name: o.name, group: unitKey(o.group, scope) ?? undefined }));
