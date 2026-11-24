import React, { useEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { buildBrainGraph } from "./brainGraph.js";

const home = { x: 0, y: 0, zoom: 1 };
const emptySelection = new Set();
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function gesturePoint(pointers) {
  const [first, second] = pointers.values();
  return second ? { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2, span: distance(first, second) } : first;
}

function zoomAt(view, factor, x, y) {
  const zoom = Math.max(.4, Math.min(6, view.zoom * factor));
  const ratio = zoom / view.zoom;
  return { zoom, x: x + (view.x - x) * ratio, y: y + (view.y - y) * ratio };
}

function placeLabels(nodes, size, selected, matches, zoom) {
  const labels = new Map();
  const areas = [];
  const priority = (node) => (node.id === selected ? 1000 : 0) +
    (matches?.has(node.id) ? 100 : 0) + (node.type === "tag" ? 18 : 0) + Math.min(node.degree, 15);
  const candidates = [...nodes].sort((a, b) => priority(b) - priority(a));
  const sparse = nodes.length <= (size.width > 700 ? 26 : 12);
  const labelLimit = Math.floor(size.width * size.height / (zoom >= 1.35 ? 7000 : 14000));
  for (const node of candidates) {
    const important = node.id === selected || matches?.has(node.id);
    if (!important && !sparse && (areas.length >= labelLimit || (node.type !== "tag" && node.degree < 2 && zoom < 1.35))) continue;
    const width = Math.min(size.width > 620 ? 148 : 108, node.label.length * 6.7 + 6);
    const placements = (node.x > size.width * .72 ? ["left", "right"] : ["right", "left"]).map((side) => {
      const left = side === "left" ? node.x - width - 13 : node.x + 13;
      return { side, left, right: left + width, top: node.y - 8, bottom: node.y + 9 };
    });
    const fits = (area) => area.left >= 7 && area.right <= size.width - 7;
    const area = placements.find((area) => fits(area) &&
      !areas.some((other) => area.left < other.right && area.right > other.left && area.top < other.bottom && area.bottom > other.top) &&
      !nodes.some((other) => other.id !== node.id && other.x > area.left - 6 && other.x < area.right + 6 &&
        other.y > area.top - 5 && other.y < area.bottom + 5)) ||
      (node.id === selected ? placements.find(fits) || placements[0] : null);
    if (!area) continue;
    labels.set(node.id, area.side);
    areas.push(area);
  }
  return labels;
}

export default function BrainMap({ entries, selection, matchingEntries, example, onSelect }) {
  const viewport = useRef(null);
  const canvas = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const suppressClick = useRef(false);
  const viewRef = useRef(home);
  const [view, setView] = useState(home);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(null);
  const [focusedNode, setFocusedNode] = useState(null);
  const graph = useMemo(() => buildBrainGraph(entries), [entries]);
  const graphNodes = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph]);

  function updateView(next) {
    viewRef.current = next;
    setView(next);
  }

  useEffect(() => {
    const element = viewport.current;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    const wheel = (event) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const factor = Math.exp(-Math.max(-120, Math.min(120, event.deltaY * (event.deltaMode ? 16 : 1))) * .0035);
      updateView(zoomAt(viewRef.current, factor, event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2));
    };
    observer.observe(element);
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      element.removeEventListener("wheel", wheel);
    };
  }, []);

  const coordinates = useMemo(() => {
    if (!size.width || !size.height) return [];
    const { minX, minY, maxX, maxY } = graph.bounds;
    const mobile = size.width < 510;
    const padding = mobile ? 36 : 112;
    const width = Math.max(maxX - minX, 1);
    const height = Math.max(maxY - minY, 1);
    const widthFit = (size.width - padding) / width;
    const fit = Math.max(.05, Math.min(1.28, widthFit, (size.height - (mobile ? 60 : 92)) / height));
    const stretch = !mobile && graph.nodes.length > 12 ? Math.max(1, Math.min(1.55, widthFit / fit)) : 1;
    const scale = fit * view.zoom;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    return graph.nodes.map((node) => ({
      ...node,
      x: (node.x - centerX) * scale * stretch + size.width / 2 + view.x,
      y: (node.y - centerY) * scale + size.height / 2 + view.y,
    }));
  }, [graph, size, view]);

  const byId = useMemo(() => new Map(coordinates.map((node) => [node.id, node])), [coordinates]);
  const selected = coordinates.find((node) => node.type === "tag" ? selection?.tag === node.tag : selection?.entryId === node.entryId)?.id;
  const active = hovered || selected;
  const neighbors = useMemo(() => {
    if (!active) return emptySelection;
    const ids = new Set([active]);
    for (const { source, target } of graph.edges) {
      if (source === active) ids.add(target);
      if (target === active) ids.add(source);
    }
    return ids;
  }, [graph, active]);
  const matches = useMemo(() => {
    if (!matchingEntries) return null;
    const ids = new Set(graph.nodes.filter((node) => matchingEntries.has(node.entryId)).map((node) => node.id));
    for (const edge of graph.edges) {
      if (edge.type === "tag" && matchingEntries.has(graphNodes.get(edge.source)?.entryId)) ids.add(edge.target);
    }
    return ids;
  }, [graph, matchingEntries, graphNodes]);

  const visibleNodes = coordinates.filter(({ x, y }) => x >= 0 && y >= 0 && x <= size.width && y <= size.height);
  const labels = placeLabels(visibleNodes, size, selected, matches, view.zoom);
  const tabNode = visibleNodes.find((node) => node.id === focusedNode)?.id ||
    visibleNodes.find((node) => node.id === selected)?.id || visibleNodes[0]?.id;

  useEffect(() => {
    const element = canvas.current;
    if (!size.width || !size.height) return;
    const context = element.getContext("2d");
    if (!context) return;
    const theme = window.getComputedStyle(element);
    const highlightedEdge = theme.getPropertyValue("--brain-accent").trim() || "#4fe3ff";
    const directEdge = theme.getPropertyValue("--brain-skill").trim() || "#bda5f6";
    const tagEdge = theme.getPropertyValue("--brain-muted").trim() || "#9bb9cb";
    const density = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(size.width * density);
    const height = Math.round(size.height * density);
    if (element.width !== width) element.width = width;
    if (element.height !== height) element.height = height;
    context.setTransform(density, 0, 0, density, 0, 0);
    context.clearRect(0, 0, size.width, size.height);

    function drawEdge(edge, emphasized) {
      const start = byId.get(edge.source);
      const end = byId.get(edge.target);
      if (!start || !end) return;
      const dim = (active && !emphasized) || (matches && (!matches.has(start.id) || !matches.has(end.id)));
      context.strokeStyle = emphasized ? highlightedEdge : edge.type === "link" ? directEdge : tagEdge;
      context.globalAlpha = emphasized ? .8 : dim ? .095 : edge.type === "link" ? .48 : .36;
      context.lineWidth = emphasized ? 1.35 : 1;
      context.beginPath();
      context.moveTo(start.x, start.y);
      context.lineTo(end.x, end.y);
      context.stroke();
    }

    for (const edge of graph.edges) if (edge.source !== active && edge.target !== active) drawEdge(edge, false);
    if (active) for (const edge of graph.edges) if (edge.source === active || edge.target === active) drawEdge(edge, true);
  }, [byId, graph, active, matches, size]);

  function localPoint(event) {
    const rect = viewport.current.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function startGesture(event) {
    if (event.button !== 0) return;
    if (!pointers.current.size) suppressClick.current = false;
    pointers.current.set(event.pointerId, localPoint(event));
    gesture.current = { origin: gesturePoint(pointers.current), view: viewRef.current };
  }

  function moveGesture(event) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, localPoint(event));
    const point = gesturePoint(pointers.current);
    const { origin, view: previous } = gesture.current;
    if (!suppressClick.current && !point.span && distance(origin, point) < 4) return;
    suppressClick.current = true;
    setDragging(true);
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
    const factor = point.span && origin.span > 0 ? point.span / origin.span : 1;
    const next = zoomAt(previous, factor, origin.x - size.width / 2, origin.y - size.height / 2);
    updateView({ ...next, x: next.x + point.x - origin.x, y: next.y + point.y - origin.y });
  }

  function endGesture(event) {
    if (!pointers.current.delete(event.pointerId)) return;
    if (pointers.current.size) gesture.current = { origin: gesturePoint(pointers.current), view: viewRef.current };
    else {
      gesture.current = null;
      setDragging(false);
    }
  }

  function openNode(event, node) {
    if (suppressClick.current && event.detail) return;
    let nearest = node;
    if (event.detail && !event.target.classList.contains("brain-node-label")) {
      const point = localPoint(event);
      let nearestDistance = distance(nearest, point);
      for (const candidate of visibleNodes) {
        const candidateDistance = distance(candidate, point);
        if (candidateDistance < nearestDistance) { nearest = candidate; nearestDistance = candidateDistance; }
      }
    }
    onSelect(nearest);
  }

  function keyNavigate(event) {
    const direction = Object.hasOwn(arrows, event.key) ? arrows[event.key] : null;
    if (event.target !== event.currentTarget) {
      const origin = byId.get(event.target.dataset.nodeId);
      if (!origin) return;
      if (event.key === "Escape") event.currentTarget.focus();
      else if (event.key === "Enter") onSelect(origin);
      else if (direction) {
        const [x, y] = direction;
        let nearest;
        let closest = Infinity;
        for (const node of visibleNodes) {
          const dx = node.x - origin.x;
          const dy = node.y - origin.y;
          const along = dx * x + dy * y;
          const across = Math.abs(dx * y - dy * x);
          const score = along + across * 2;
          if (along > 1 && score < closest) { nearest = node; closest = score; }
        }
        if (nearest) event.currentTarget.querySelector(`[data-node-id="${CSS.escape(nearest.id)}"]`)?.focus({ preventScroll: true });
      } else return;
      event.preventDefault();
      return;
    }
    if (direction) {
      const [x, y] = direction;
      updateView({ ...view, x: view.x - x * 48, y: view.y - y * 48 });
    } else if (event.key === "+" || event.key === "=") updateView(zoomAt(view, 1.25, 0, 0));
    else if (event.key === "-") updateView(zoomAt(view, .8, 0, 0));
    else if (event.key === "0" || event.key === "Home") updateView(home);
    else return;
    event.preventDefault();
  }

  return (
    <div className="brain-map">
      <div className={`brain-viewport${dragging ? " is-dragging" : ""}`} ref={viewport}
        role="group" aria-label="Knowledge graph" aria-describedby="brain-map-controls" tabIndex={0} onKeyDown={keyNavigate}
        onPointerDown={startGesture} onPointerMove={moveGesture} onPointerUp={endGesture}
        onPointerCancel={endGesture} onLostPointerCapture={endGesture} onPointerLeave={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) endGesture(event);
          setHovered(null);
        }}>
        <canvas ref={canvas} aria-hidden="true" />
        {visibleNodes.map((node) => {
          const isSelected = selected === node.id;
          const isActive = active === node.id;
          const dimmed = Boolean((matches && !matches.has(node.id)) || (active && !neighbors.has(node.id)));
          const radius = (node.type === "tag" ? 5.6 : 3.7) + Math.min(node.degree, 10) * (node.type === "tag" ? .52 : .36);
          const labelSide = labels.get(node.id) || (node.x > size.width * .72 ? "left" : "right");
          return <button
            type="button" key={node.id} className={`brain-node${dimmed && !isSelected && !isActive ? " is-dim" : ""}${isActive ? " is-active" : ""}`}
            data-node-kind={node.type} data-node-id={node.id} tabIndex={node.id === tabNode ? 0 : -1}
            style={{ left: node.x, top: node.y, "--node-size": `${radius * 2}px` }}
            aria-label={`${node.type === "tag" ? "Explore tag " : "Open "}${node.label}`} aria-pressed={isSelected}
            onPointerEnter={(event) => { if (event.pointerType !== "touch" && !gesture.current) setHovered(node.id); }}
            onPointerLeave={() => setHovered((current) => current === node.id ? null : current)}
            onFocus={() => { setFocusedNode(node.id); setHovered(node.id); }} onBlur={() => setHovered((current) => current === node.id ? null : current)}
            onClick={(event) => openNode(event, node)}>
            <span className="brain-node-dot" aria-hidden="true" />
            <span aria-hidden="true" className={`brain-node-label${labels.has(node.id) || isSelected || isActive ? " is-visible" : ""}${labelSide === "left" ? " is-left" : ""}`}>{node.label}</span>
          </button>;
        })}
        {!graph.nodes.length && <div className="brain-map-empty">No entries to map.</div>}
      </div>
      {example && <span className="brain-map-example">Example graph</span>}
      {graph.shownEntries < graph.totalEntries && <span className="brain-map-limit">Showing {graph.shownEntries} of {graph.totalEntries} entries</span>}
      <div className="brain-zoom" aria-label="Graph zoom controls">
        <button type="button" aria-label="Zoom out" title="Zoom out" disabled={view.zoom <= .4} onClick={() => updateView(zoomAt(view, .8, 0, 0))}><Minus size={17} /></button>
        <span className="brain-zoom-value" aria-label="Zoom level">{Math.round(view.zoom * 100)}%</span>
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={view.zoom >= 6} onClick={() => updateView(zoomAt(view, 1.25, 0, 0))}><Plus size={17} /></button>
        <button type="button" aria-label="Fit graph" title="Fit graph" onClick={() => updateView(home)}><Maximize size={16} /></button>
      </div>
    </div>
  );
}
