/** D3.js force-directed graph visualization of trace events. */

import React, { useEffect, useRef, useCallback } from 'react';
import * as d3 from 'd3';
import { EventType } from '@/types';
import { GraphData, D3Node, D3Link } from '@/types/trace';

const EVENT_COLORS: Record<EventType, string> = {
  llm_call: '#a855f7',
  tool_call: '#06b6d4',
  decision: '#f59e0b',
  memory_read: '#6366f1',
  memory_write: '#6366f1',
  user_input: '#10b981',
  error: '#ef4444',
};

/** Return node radius for sizing (used for arrowhead offset too). */
function nodeRadius(d: D3Node): number {
  const tokens = d.event.tokens_input + d.event.tokens_output;
  return Math.max(16, Math.min(32, 16 + tokens / 500));
}

/** Append the correct SVG shape for the given event type to a D3 selection. */
function appendNodeShape(
  selection: d3.Selection<SVGGElement, D3Node, SVGGElement, unknown>,
) {
  // Circles: llm_call, user_input, error (default)
  selection
    .filter((d) => ['llm_call', 'user_input', 'error'].includes(d.event.event_type))
    .append('circle')
    .attr('r', nodeRadius)
    .attr('fill', (d) => `${EVENT_COLORS[d.event.event_type] || '#6b6b80'}25`)
    .attr('stroke', (d) => EVENT_COLORS[d.event.event_type] || '#6b6b80')
    .attr('stroke-width', 1.5);

  // Rounded rect: tool_call
  selection
    .filter((d) => d.event.event_type === 'tool_call')
    .append('rect')
    .attr('x', (d) => -nodeRadius(d))
    .attr('y', (d) => -nodeRadius(d) * 0.7)
    .attr('width', (d) => nodeRadius(d) * 2)
    .attr('height', (d) => nodeRadius(d) * 1.4)
    .attr('rx', 6)
    .attr('ry', 6)
    .attr('fill', (d) => `${EVENT_COLORS[d.event.event_type]}25`)
    .attr('stroke', (d) => EVENT_COLORS[d.event.event_type])
    .attr('stroke-width', 1.5);

  // Diamond: decision
  selection
    .filter((d) => d.event.event_type === 'decision')
    .append('polygon')
    .attr('points', (d) => {
      const r = nodeRadius(d);
      return `0,${-r} ${r},0 0,${r} ${-r},0`;
    })
    .attr('fill', (d) => `${EVENT_COLORS[d.event.event_type]}25`)
    .attr('stroke', (d) => EVENT_COLORS[d.event.event_type])
    .attr('stroke-width', 1.5);

  // Hexagon: memory_read, memory_write
  selection
    .filter((d) => ['memory_read', 'memory_write'].includes(d.event.event_type))
    .append('polygon')
    .attr('points', (d) => {
      const r = nodeRadius(d);
      const angles = [0, 60, 120, 180, 240, 300].map((a) => (a * Math.PI) / 180);
      return angles.map((a) => `${r * Math.cos(a)},${r * Math.sin(a)}`).join(' ');
    })
    .attr('fill', (d) => `${EVENT_COLORS[d.event.event_type]}25`)
    .attr('stroke', (d) => EVENT_COLORS[d.event.event_type])
    .attr('stroke-width', 1.5);
}

interface TraceGraphProps {
  graphData: GraphData;
  selectedEventId: string | null;
  onSelectEvent: (id: string) => void;
}

/** Resolve a link endpoint (may be an id string or a resolved node) to its id. */
function endpointId(end: string | D3Node): string {
  return typeof end === 'string' ? end : end.id;
}

export function TraceGraph({ graphData, selectedEventId, onSelectEvent }: TraceGraphProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const simulationRef = useRef<d3.Simulation<D3Node, D3Link> | null>(null);
  // Persist node positions across renders so incremental replay steps don't
  // reshuffle the whole graph — nodes keep the spot the simulation settled them at.
  const positionsRef = useRef<Map<string, { x: number; y: number; vx: number; vy: number }>>(new Map());
  // Keep the latest select callback in a ref so a new function identity from the
  // parent doesn't force a full graph rebuild.
  const onSelectRef = useRef(onSelectEvent);
  onSelectRef.current = onSelectEvent;

  const renderGraph = useCallback(() => {
    if (!svgRef.current) return;
    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const width = svgRef.current.clientWidth || 800;
    const height = svgRef.current.clientHeight || 600;

    // Clone the memoized data so d3's mutations stay local, and restore any
    // position we already know for each node.
    const nodes: D3Node[] = graphData.nodes.map((n) => {
      const prev = positionsRef.current.get(n.id);
      return prev ? { ...n, x: prev.x, y: prev.y, vx: prev.vx, vy: prev.vy } : { ...n };
    });
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    const links: D3Link[] = graphData.links.map((l) => ({ ...l }));

    if (nodes.length === 0) {
      positionsRef.current.clear();
      return;
    }

    // Seed brand-new nodes just below their parent so the tree grows outward
    // instead of spawning at the origin and flying across the canvas.
    links.forEach((l) => {
      const parent = nodeById.get(endpointId(l.source));
      const child = nodeById.get(endpointId(l.target));
      if (child && child.x == null && parent && parent.x != null) {
        child.x = parent.x + (Math.random() - 0.5) * 40;
        child.y = (parent.y ?? height / 2) + 70;
      }
    });

    // A settled layout already exists whenever at least one node carried a
    // position over from the previous render.
    const hasWarmLayout = nodes.some((n) => positionsRef.current.has(n.id));

    // Container group with zoom
    const g = svg.append('g').attr('class', 'graph-container');

    svg.call(
      d3.zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.1, 4])
        .on('zoom', (event) => {
          g.attr('transform', event.transform.toString());
        }) as unknown as (selection: d3.Selection<SVGSVGElement, unknown, null, undefined>) => void
    );

    // Defs: arrowhead + glow filter
    const defs = svg.append('defs');

    defs.append('marker')
      .attr('id', 'arrowhead')
      .attr('viewBox', '0 -5 10 10')
      .attr('refX', 22)
      .attr('refY', 0)
      .attr('markerWidth', 6)
      .attr('markerHeight', 6)
      .attr('orient', 'auto')
      .append('path')
      .attr('d', 'M0,-5L10,0L0,5')
      .attr('fill', 'var(--border-default)');

    const filter = defs.append('filter').attr('id', 'glow');
    filter.append('feGaussianBlur').attr('stdDeviation', '3').attr('result', 'coloredBlur');
    const feMerge = filter.append('feMerge');
    feMerge.append('feMergeNode').attr('in', 'coloredBlur');
    feMerge.append('feMergeNode').attr('in', 'SourceGraphic');

    // Force simulation. forceX/forceY give the tree a gentle top-to-bottom pull
    // so parents sit above children and edges cross less often.
    const simulation = d3.forceSimulation<D3Node>(nodes)
      .force('link', d3.forceLink<D3Node, D3Link>(links).id((d) => d.id).distance(90).strength(0.6))
      .force('charge', d3.forceManyBody().strength(-260))
      .force('x', d3.forceX(width / 2).strength(0.06))
      .force('y', d3.forceY(height / 2).strength(0.06))
      .force('collision', d3.forceCollide(40))
      // Reheat gently when we already have a layout; do a full solve only the first time.
      .alpha(hasWarmLayout ? 0.35 : 0.9)
      .alphaDecay(0.045);

    simulationRef.current = simulation;

    // Links
    const link = g.append('g').selectAll<SVGLineElement, D3Link>('line')
      .data(links)
      .join('line')
      .attr('stroke', 'var(--border-default)')
      .attr('stroke-opacity', 0.6)
      .attr('stroke-width', 1.5)
      .attr('marker-end', 'url(#arrowhead)');

    // Node groups
    const node = g.append('g').selectAll<SVGGElement, D3Node>('g')
      .data(nodes)
      .join('g')
      .attr('class', 'node')
      .style('cursor', 'pointer')
      .call(
        d3.drag<SVGGElement, D3Node>()
          .on('start', (event, d) => {
            if (!event.active) simulation.alphaTarget(0.2).restart();
            d.fx = d.x;
            d.fy = d.y;
          })
          .on('drag', (event, d) => {
            d.fx = event.x;
            d.fy = event.y;
          })
          .on('end', (event, d) => {
            if (!event.active) simulation.alphaTarget(0);
            d.fx = null;
            d.fy = null;
          })
      )
      .on('click', (_event, d) => {
        onSelectRef.current(d.id);
      });

    // Append shape based on event type
    appendNodeShape(node);

    // Node labels
    node.append('text')
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'central')
      .attr('fill', (d) => EVENT_COLORS[d.event.event_type] || '#6b6b80')
      .attr('font-size', '9px')
      .attr('font-family', 'JetBrains Mono, monospace')
      .attr('font-weight', '600')
      .text((d) => d.event.event_name.slice(0, 8));

    // Tooltip title
    node.append('title').text((d) => `${d.event.event_type}: ${d.event.event_name}`);

    // Apply the current selection highlight to the freshly drawn nodes.
    applyHighlight(node, selectedEventId);

    // Tick handler: position elements and persist positions for the next render.
    simulation.on('tick', () => {
      link
        .attr('x1', (d) => (d.source as D3Node).x || 0)
        .attr('y1', (d) => (d.source as D3Node).y || 0)
        .attr('x2', (d) => (d.target as D3Node).x || 0)
        .attr('y2', (d) => (d.target as D3Node).y || 0);

      node.attr('transform', (d) => `translate(${d.x || 0},${d.y || 0})`);
    });

    // Save positions once the layout settles so the next render restores them.
    const savePositions = () => {
      const next = new Map<string, { x: number; y: number; vx: number; vy: number }>();
      nodes.forEach((n) => {
        if (n.x != null && n.y != null) {
          next.set(n.id, { x: n.x, y: n.y, vx: n.vx ?? 0, vy: n.vy ?? 0 });
        }
      });
      positionsRef.current = next;
    };
    simulation.on('end', savePositions);
    // Persist during interaction too, so a mid-flight rebuild keeps positions.
    simulation.on('tick.persist', savePositions);
  }, [graphData]);

  // Rebuild the graph when the data changes (node/link set), not when selection changes.
  useEffect(() => {
    renderGraph();
    return () => {
      simulationRef.current?.stop();
    };
  }, [renderGraph]);

  // Update selection highlight in place — no simulation restart, no reshuffle.
  useEffect(() => {
    if (!svgRef.current) return;
    const nodeSel = d3.select(svgRef.current)
      .selectAll<SVGGElement, D3Node>('g.node');
    applyHighlight(nodeSel, selectedEventId);
  }, [selectedEventId, graphData]);

  return (
    <svg
      ref={svgRef}
      className="trace-graph w-full h-full"
      style={{ background: 'transparent' }}
      role="img"
      aria-label="Trace event graph"
    />
  );
}

/** Toggle the glow + thicker stroke on whichever node is selected. */
function applyHighlight(
  nodeSel: d3.Selection<SVGGElement, D3Node, d3.BaseType, unknown>,
  selectedEventId: string | null,
) {
  nodeSel.each(function (d) {
    const selected = d.id === selectedEventId;
    d3.select(this)
      .selectAll<SVGElement, D3Node>('circle,rect,polygon')
      .attr('stroke-width', selected ? 3 : 1.5)
      .attr('filter', selected ? 'url(#glow)' : null);
  });
}
