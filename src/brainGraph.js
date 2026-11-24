export const ENTRY_LIMIT = 160;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const CELL = 100;

const normalize = (value) => value.trim().toLowerCase();

function connectedComponents(nodes, neighbors) {
  const visited = new Set();
  const components = [];
  for (const node of nodes) {
    if (visited.has(node.id)) continue;
    const component = [node];
    visited.add(node.id);
    for (const member of component) {
      for (const next of neighbors.get(member.id)) {
        if (visited.has(next.id)) continue;
        component.push(next);
        visited.add(next.id);
      }
    }
    components.push(component);
  }
  return components.sort((a, b) => b.length - a.length);
}

function getBounds(nodes) {
  if (!nodes.length) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return {
    minX: Math.min(...nodes.map(({ x }) => x)),
    minY: Math.min(...nodes.map(({ y }) => y)),
    maxX: Math.max(...nodes.map(({ x }) => x)),
    maxY: Math.max(...nodes.map(({ y }) => y)),
  };
}

function separateNearNodes(positions) {
  const cells = new Map();
  for (const [index, point] of positions.entries()) {
    const x = Math.floor(point.x / CELL);
    const y = Math.floor(point.y / CELL);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const otherIndex of cells.get(`${x + dx},${y + dy}`) || []) {
          const other = positions[otherIndex];
          const vx = point.x - other.x || .001;
          const vy = point.y - other.y;
          const distance = Math.hypot(vx, vy);
          if (distance >= CELL) continue;
          const push = Math.max(0, 1320 / Math.max(100, distance ** 2) - .13)
            + Math.max(0, 39 - distance) * .17;
          const fx = push * vx / distance;
          const fy = push * vy / distance;
          point.fx += fx;
          point.fy += fy;
          other.fx -= fx;
          other.fy -= fy;
        }
      }
    }
    const key = `${x},${y}`;
    const cell = cells.get(key) || [];
    cell.push(index);
    cells.set(key, cell);
  }
}

function layoutComponent(component, neighbors, cluster) {
  if (component.length === 1) return [{ ...component[0], cluster, x: 0, y: 0 }];
  const points = [...component].sort((a, b) => b.degree - a.degree).map((node, index) => {
    const angle = index * GOLDEN_ANGLE + cluster * .77;
    const radius = 37 * Math.sqrt(index);
    return { node, x: radius * Math.cos(angle), y: radius * Math.sin(angle) * .82, fx: 0, fy: 0, vx: 0, vy: 0 };
  });
  const pointById = new Map(points.map((point, index) => [point.node.id, index]));
  const springs = points.flatMap((point, index) => neighbors.get(point.node.id)
    .map((other) => pointById.get(other.id))
    .filter((otherIndex) => index < otherIndex)
    .map((otherIndex) => [point, points[otherIndex]]));

  const rounds = Math.min(145, 90 + points.length);
  for (let step = 0; step < rounds; step += 1) {
    for (const point of points) {
      // Light gravity keeps connected groups compact without adding a visible hub.
      point.fx = -point.x * .002;
      point.fy = -point.y * .0028;
    }
    separateNearNodes(points);
    for (const [source, target] of springs) {
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const distance = Math.hypot(dx, dy) || 1;
      const strength = .075 / Math.sqrt(Math.min(source.node.degree, target.node.degree));
      const tension = strength * (distance - 74);
      const fx = tension * dx / distance;
      const fy = tension * dy / distance;
      source.fx += fx;
      source.fy += fy;
      target.fx -= fx;
      target.fy -= fy;
    }
    const speed = 1.2 + 8 * (1 - step / rounds);
    for (const point of points) {
      point.vx = .72 * (point.vx + point.fx);
      point.vy = .72 * (point.vy + point.fy);
      const limit = Math.min(1, speed / (Math.hypot(point.vx, point.vy) || 1));
      point.x += limit * point.vx;
      point.y += limit * point.vy;
    }
  }

  return points.map(({ node, x, y }) => ({ ...node, cluster, x, y }));
}

function placeComponents(components, neighbors) {
  const placed = [];
  const positioned = components.flatMap((component, cluster) => {
    const members = layoutComponent(component, neighbors, cluster);
    const { minX, minY, maxX, maxY } = getBounds(members);
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const w = (maxX - minX) / 2 + 23;
    const h = (maxY - minY) / 2 + 23;
    let x = 0;
    let y = 0;
    // Search a widening spiral so small, disconnected groups fill gaps around the larger ones.
    for (let attempt = 0; ; attempt += 1) {
      const radius = 48 * Math.sqrt(attempt);
      const angle = attempt * GOLDEN_ANGLE;
      x = radius * Math.cos(angle) * 1.25;
      y = radius * Math.sin(angle) * .78;
      if (placed.every((other) => Math.abs(other.x - x) >= other.w + w || Math.abs(other.y - y) >= other.h + h)) break;
    }
    placed.push({ x, y, w, h });
    return members.map((node) => ({ ...node, x: node.x + x - centerX, y: node.y + y - centerY }));
  });

  const { minX, minY, maxX, maxY } = getBounds(positioned);
  const scale = Math.min(1.28, 1280 / Math.max(1, maxX - minX), 720 / Math.max(1, maxY - minY));
  return positioned.map((node) => ({
    ...node,
    x: (node.x - (minX + maxX) / 2) * scale,
    y: (node.y - (minY + maxY) / 2) * scale,
  }));
}

export function buildBrainGraph(entries) {
  const nodes = new Map();
  const neighbors = new Map();
  const edges = [];
  const visible = entries.slice(0, ENTRY_LIMIT);
  const entryId = (id) => `entry:${id}`;
  const titleIds = new Map();

  function addNode(node) {
    if (nodes.has(node.id)) return nodes.get(node.id);
    nodes.set(node.id, node);
    neighbors.set(node.id, []);
    return node;
  }

  function connect(source, target, type) {
    edges.push({ source: source.id, target: target.id, type });
    neighbors.get(source.id).push(target);
    neighbors.get(target.id).push(source);
    source.degree += 1;
    target.degree += 1;
  }

  for (const entry of entries) {
    const title = normalize(entry.title);
    titleIds.set(title, titleIds.has(title) ? null : entryId(entry.id));
  }
  for (const entry of visible) {
    addNode({ id: entryId(entry.id), type: entry.kind, label: entry.title, entryId: entry.id, degree: 0 });
  }

  const directLinks = new Set();
  for (const entry of visible) {
    const node = nodes.get(entryId(entry.id));
    const tags = new Set(entry.tags.map(normalize).filter(Boolean));
    for (const tag of tags) {
      const topic = addNode({ id: `tag:${tag}`, type: "tag", label: tag, tag, degree: 0 });
      connect(node, topic, "tag");
    }
    for (const [, found] of entry.body.matchAll(/\[\[([^\[\]\n\r]+)\]\]/g)) {
      const id = titleIds.get(normalize(found.split("|", 1)[0]));
      const other = nodes.get(id);
      if (!other || other === node) continue;
      const pair = JSON.stringify([node.id, other.id].sort());
      if (directLinks.has(pair)) continue;
      directLinks.add(pair);
      connect(node, other, "link");
    }
  }

  const components = connectedComponents(nodes.values(), neighbors);
  const positioned = placeComponents(components, neighbors);
  return {
    nodes: positioned,
    edges,
    shownEntries: visible.length,
    totalEntries: entries.length,
    bounds: getBounds(positioned),
  };
}
