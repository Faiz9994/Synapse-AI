"use client";

import { useId } from "react";
import { getColorTheme, normalizeDiagram, type DiagramNode, type DiagramTheme } from "./diagram-utils";

type Box = {
  node: DiagramNode;
  theme: DiagramTheme;
  isCenter: boolean;
  cx: number;
  cy: number;
  w: number;
  h: number;
  heading: string[];
  details: string[][];
  headingFont: number;
  detailFont: number;
};

function wrapLabel(text: string, maxChars: number, maxLines = 3) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) current = word;
    else if ((current + " " + word).length <= maxChars) current += " " + word;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (!lines.length) lines.push(text.slice(0, maxChars));
  return lines.slice(0, maxLines);
}

function boundaryPoint(box: { cx: number; cy: number; w: number; h: number }, towardX: number, towardY: number) {
  const dx = towardX - box.cx;
  const dy = towardY - box.cy;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const tx = ux !== 0 ? (box.w / 2) / Math.abs(ux) : Number.POSITIVE_INFINITY;
  const ty = uy !== 0 ? (box.h / 2) / Math.abs(uy) : Number.POSITIVE_INFINITY;
  const dist = Math.min(tx, ty);
  return { x: box.cx + ux * dist, y: box.cy + uy * dist, ux, uy };
}

export function DiagramView({ data, width, height }: { data: Record<string, unknown>; width: number; height: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const diagram = normalizeDiagram(data);
  const W = Math.max(200, width);
  const H = Math.max(160, height);

  if (!diagram.nodes.length) {
    return <div className="grid size-full place-items-center rounded-xl border border-zinc-200 bg-white/95 text-xs text-zinc-400">No diagram data</div>;
  }

  const titleH = diagram.title && diagram.layout !== "mindmap" ? 26 : 6;
  const baseFont = W < 340 ? 10 : 11;
  const detailFont = Math.max(8, baseFont - 1);
  const isMindmap = diagram.layout === "mindmap";
  const centerNode = isMindmap
    ? diagram.nodes.find((node) => node.center) ?? diagram.nodes[0]
    : undefined;

  function measure(node: DiagramNode, index: number, maxWidth: number, isCenter: boolean): Box {
    const theme = getColorTheme(node.color, index);
    const headingFont = isCenter ? baseFont + 4 : baseFont + 1;
    const contentWidth = Math.max(40, maxWidth - 18);
    const headingChars = Math.max(6, Math.floor(contentWidth / (headingFont * 0.56)));
    const rawHeading = `${node.icon ? `${node.icon} ` : ""}${node.label}`;
    const heading = wrapLabel(rawHeading, headingChars, isCenter ? 3 : 2);
    const detailChars = Math.max(8, Math.floor((contentWidth - 8) / (detailFont * 0.53)));
    const details: string[][] = [];
    let detailLines = 0;
    for (const detail of node.details.slice(0, isCenter ? 0 : 5)) {
      const lines = wrapLabel(detail, detailChars, 2);
      if (detailLines + lines.length > 9) break;
      details.push(lines);
      detailLines += lines.length;
    }
    const headingLineH = headingFont + 3;
    const detailLineH = detailFont + 3;
    const padY = isCenter ? 12 : 8;
    const h = padY * 2 + heading.length * headingLineH + (detailLines ? 4 + detailLines * detailLineH : 0);
    return {
      node,
      theme,
      isCenter,
      cx: 0,
      cy: 0,
      w: maxWidth,
      h: Math.max(30, h),
      heading,
      details,
      headingFont,
      detailFont,
    };
  }

  const boxes: Box[] = [];
  const boxMap = new Map<string, Box>();

  if (isMindmap && centerNode) {
    const centerWidth = Math.min(170, Math.max(104, W * 0.29));
    const branchWidth = Math.max(92, Math.min(186, (W - centerWidth - 28) / 2));
    const branches = diagram.nodes.filter((node) => node.id !== centerNode.id);

    const centerBox = measure(centerNode, 0, centerWidth, true);
    centerBox.cx = W / 2;
    centerBox.cy = titleH + (H - titleH - 6) / 2;
    boxes.push(centerBox);
    boxMap.set(centerNode.id, centerBox);

    const leftSide: Box[] = [];
    const rightSide: Box[] = [];
    let leftCount = 0;
    let rightCount = 0;
    branches.forEach((node, index) => {
      const box = measure(node, index + 1, branchWidth, false);
      if (Number.isFinite(node.x) && Number.isFinite(node.y)) {
        box.cx = Math.min(Math.max((node.x / 100) * W, box.w / 2 + 4), W - box.w / 2 - 4);
        box.cy = Math.min(Math.max(titleH + (node.y / 100) * (H - titleH - 6), titleH + box.h / 2 + 2), H - box.h / 2 - 4);
        boxes.push(box);
        boxMap.set(node.id, box);
        return;
      }
      const goLeft = leftCount <= rightCount;
      if (goLeft) {
        leftCount++;
        leftSide.push(box);
        box.cx = 6 + box.w / 2;
      } else {
        rightCount++;
        rightSide.push(box);
        box.cx = W - 6 - box.w / 2;
      }
      boxes.push(box);
      boxMap.set(node.id, box);
    });

    const placeColumn = (column: Box[]) => {
      if (!column.length) return;
      const available = H - titleH - 10;
      const total = column.reduce((sum, box) => sum + box.h, 0);
      let gap = 12;
      if (column.length > 1 && total + gap * (column.length - 1) > available) {
        gap = Math.max(3, (available - total) / (column.length - 1));
      }
      const stackHeight = total + gap * (column.length - 1);
      let y = titleH + 5 + Math.max(0, (available - stackHeight) / 2);
      for (const box of column) {
        box.cy = Math.min(Math.max(y + box.h / 2, titleH + box.h / 2 + 2), H - box.h / 2 - 4);
        y += box.h + gap;
      }
    };
    placeColumn(leftSide);
    placeColumn(rightSide);
  } else {
    const count = diagram.nodes.length;
    const autoPositions = computeAutoPositions(diagram.layout, count);
    const columnWidths = computeColumnWidths(diagram.layout, count, W);
    diagram.nodes.forEach((node, index) => {
      const box = measure(node, index, columnWidths[index], false);
      const auto = autoPositions[index] ?? { x: 50, y: 50 };
      const px = Number.isFinite(node.x) ? node.x : auto.x;
      const py = Number.isFinite(node.y) ? node.y : auto.y;
      box.cx = Math.min(Math.max((px / 100) * W, box.w / 2 + 4), W - box.w / 2 - 4);
      box.cy = Math.min(Math.max(titleH + (py / 100) * (H - titleH - 6), titleH + box.h / 2 + 2), H - box.h / 2 - 4);
      boxes.push(box);
      boxMap.set(node.id, box);
    });
  }

  function renderEdges() {
    return diagram.edges.map((edge, index) => {
      const fromBox = boxMap.get(edge.from);
      const toBox = boxMap.get(edge.to);
      if (!fromBox || !toBox) return null;
      const startPoint = boundaryPoint(fromBox, toBox.cx, toBox.cy);
      const endPoint = boundaryPoint(toBox, fromBox.cx, fromBox.cy);
      const color = edge.color ? getColorTheme(edge.color, index).border : toBox.theme.border;
      if (isMindmap) {
        const dx = endPoint.x - startPoint.x;
        const path = `M ${startPoint.x} ${startPoint.y} C ${startPoint.x + dx * 0.5} ${startPoint.y}, ${endPoint.x - dx * 0.5} ${endPoint.y}, ${endPoint.x} ${endPoint.y}`;
        const midX = (startPoint.x + endPoint.x) / 2;
        const midY = (startPoint.y + endPoint.y) / 2;
        return (
          <g key={`edge-${index}`}>
            <path d={path} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
            <circle cx={startPoint.x} cy={startPoint.y} r={3.2} fill={color} />
            <circle cx={endPoint.x} cy={endPoint.y} r={2.6} fill={color} />
            {edge.label && (
              <text x={midX} y={midY - 5} textAnchor="middle" fontSize={detailFont} fontWeight={350} fill="#475569" stroke="#ffffff" strokeWidth={3} paintOrder="stroke">
                {edge.label}
              </text>
            )}
          </g>
        );
      }
      const arrow = 7;
      const baseX = endPoint.x - endPoint.ux * arrow;
      const baseY = endPoint.y - endPoint.uy * arrow;
      const perpX = -endPoint.uy;
      const perpY = endPoint.ux;
      const midX = (startPoint.x + endPoint.x) / 2;
      const midY = (startPoint.y + endPoint.y) / 2;
      return (
        <g key={`edge-${index}`}>
          <line
            x1={startPoint.x}
            y1={startPoint.y}
            x2={endPoint.x - endPoint.ux * (arrow - 1)}
            y2={endPoint.y - endPoint.uy * (arrow - 1)}
            stroke={color}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <polygon
            points={`${endPoint.x},${endPoint.y} ${baseX + perpX * 3.4},${baseY + perpY * 3.4} ${baseX - perpX * 3.4},${baseY - perpY * 3.4}`}
            fill={color}
          />
          {edge.label && (
            <text x={midX} y={midY - 5} textAnchor="middle" fontSize={detailFont} fontWeight={350} fill="#475569" stroke="#ffffff" strokeWidth={3} paintOrder="stroke">
              {edge.label}
            </text>
          )}
        </g>
      );
    });
  }

  function renderCard(box: Box) {
    const { node, theme, isCenter, cx, cy, w, h, heading, details, headingFont, detailFont: df } = box;
    const x = cx - w / 2;
    const y = cy - h / 2;
    const headingLineH = headingFont + 3;
    const detailLineH = df + 3;
    const padY = isCenter ? 12 : 8;
    const shape = isCenter && node.shape === "box" ? "pill" : node.shape;
    const cardShape = shape === "circle" ? (
      <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} fill={theme.soft} stroke={theme.border} strokeWidth={isCenter ? 2.4 : 1.8} filter={`url(#shadow-${uid})`} />
    ) : shape === "diamond" ? (
      <polygon
        points={`${cx},${y - 4} ${x + w + 6},${cy} ${cx},${y + h + 4} ${x - 6},${cy}`}
        fill={theme.soft}
        stroke={theme.border}
        strokeWidth={isCenter ? 2.4 : 1.8}
        filter={`url(#shadow-${uid})`}
      />
    ) : (
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={shape === "pill" ? h / 2 : isCenter ? 20 : 10}
        fill={theme.soft}
        stroke={theme.border}
        strokeWidth={isCenter ? 2.4 : 1.8}
        filter={`url(#shadow-${uid})`}
      />
    );

    const headingStartY = y + padY + headingFont * 0.88;
    const headingEls = heading.map((line, lineIndex) => (
      <text
        key={`h-${lineIndex}`}
        x={isCenter ? cx : x + 10}
        y={headingStartY + lineIndex * headingLineH}
        textAnchor={isCenter ? "middle" : "start"}
        fontSize={headingFont}
        fontWeight={500}
        fill={theme.text}
      >
        {line}
      </text>
    ));

    let detailY = y + padY + heading.length * headingLineH + (details.length ? 4 : 0);
    const detailEls = details.flatMap((lines, detailIndex) => {
      const els = lines.map((line, lineIndex) => {
        const baseline = detailY + df * 0.9 + lineIndex * detailLineH;
        return (
          <text key={`d-${detailIndex}-${lineIndex}`} x={x + 18} y={baseline} fontSize={df} fontWeight={320} fill="#334155">
            {line}
          </text>
        );
      });
      const bullet = <circle key={`b-${detailIndex}`} cx={x + 11} cy={detailY + df * 0.9 - 3} r={2} fill={theme.border} />;
      detailY += lines.length * detailLineH + 1;
      return [bullet, ...els];
    });

    return (
      <g key={`card-${node.id}`}>
        {cardShape}
        {headingEls}
        {detailEls}
      </g>
    );
  }

  const centerTheme = centerNode ? boxMap.get(centerNode.id)?.theme : undefined;

  return (
    <div className="size-full overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
      <svg viewBox={`0 0 ${W} ${H}`} className="size-full" role="img" aria-label={diagram.title ? `Diagram: ${diagram.title}` : "Diagram"}>
        <defs>
          <filter id={`shadow-${uid}`} x="-10%" y="-10%" width="120%" height="130%">
            <feDropShadow dx="0" dy="1.5" stdDeviation="1.8" floodColor="#0f172a" floodOpacity="0.14" />
          </filter>
        </defs>
        {isMindmap && centerTheme && (
          <>
            <circle cx={W / 2} cy={titleH + (H - titleH) / 2} r={Math.min(W, H) * 0.33} fill={centerTheme.soft} opacity={0.7} />
            <circle cx={W / 2} cy={titleH + (H - titleH) / 2} r={Math.min(W, H) * 0.19} fill="#ffffff" opacity={0.6} />
          </>
        )}
        {diagram.title && diagram.layout !== "mindmap" && (
          <text x={12} y={17} fontSize={12.5} fontWeight={500} fill="#18181b">
            {diagram.title}
          </text>
        )}
        <g>{renderEdges()}</g>
        <g>{boxes.map((box) => renderCard(box))}</g>
      </svg>
    </div>
  );
}

function computeAutoPositions(layout: string, count: number) {
  if (count <= 0) return [];
  if (layout === "cycle") {
    return Array.from({ length: count }, (_, index) => {
      const angle = (-90 + (index * 360) / count) * (Math.PI / 180);
      return { x: 50 + 32 * Math.cos(angle), y: 50 + 34 * Math.sin(angle) };
    });
  }
  if (layout === "layers") {
    return Array.from({ length: count }, (_, index) => ({
      x: 50,
      y: count === 1 ? 50 : 12 + (index * 76) / (count - 1),
    }));
  }
  if (layout === "flow" && count <= 3) {
    return Array.from({ length: count }, (_, index) => ({
      x: ((index + 1) / (count + 1)) * 100,
      y: 50,
    }));
  }
  if (layout === "flow" && count === 4) {
    return [
      { x: 26, y: 28 },
      { x: 74, y: 28 },
      { x: 74, y: 74 },
      { x: 26, y: 74 },
    ];
  }
  const cols = layout === "grid" ? Math.ceil(Math.sqrt(count)) : Math.min(3, count);
  const rows = Math.ceil(count / cols);
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / cols);
    const col = index % cols;
    const rowCount = Math.min(cols, count - row * cols);
    return {
      x: ((col + 1) / (rowCount + 1)) * 100,
      y: rows === 1 ? 50 : 20 + (row * 58) / (rows - 1),
    };
  });
}

function computeColumnWidths(layout: string, count: number, W: number) {
  const available = W - 16;
  if (layout === "layers") return Array.from({ length: count }, () => Math.min(240, W - 28));
  let cols = 1;
  if (layout === "flow") cols = count <= 3 ? count : count === 4 ? 2 : 3;
  else if (layout === "grid") cols = Math.ceil(Math.sqrt(count));
  else if (layout === "cycle") cols = 2;
  const gap = 12;
  const width = (available - gap * (cols - 1)) / cols;
  if (layout === "cycle") return Array.from({ length: count }, () => Math.min(152, W * 0.32));
  return Array.from({ length: count }, () => Math.max(84, Math.min(190, width)));
}
