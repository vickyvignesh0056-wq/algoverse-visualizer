import React, { useMemo } from 'react';
import type { ExecutionEvent, HeapObject } from '../../../shared/schema';
import { formatRuntimeValue } from '../../engine/traceStore';

interface Props {
  event: ExecutionEvent;
  selectedMemoryAddr: string | null;
  onSelectAddress: (addr: string) => void;
  zoom: number;
  hideAutoDriver?: boolean;
}

interface PlacedHeapBox {
  addr: string;
  obj: HeapObject;
  x: number;
  y: number;
  w: number;
  h: number;
  fieldDotAnchors: Record<string, { x: number; y: number; targetAddr: string }>;
  elementDotAnchors: Array<{ idx: number; x: number; y: number; targetAddr: string }>;
}

interface FrameBox {
  frameId: string;
  title: string;
  isTop: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  rows: Array<{
    name: string;
    display: string;
    refAddr: string | null;
    dotX: number;
    dotY: number;
    rowY: number;
  }>;
}

const FRAME_X = 24;
const FRAME_W = 212;
const ROW_H = 28;
const HEAP_START_X = 310;

function computeHeapBoxSize(obj: HeapObject): { w: number; h: number } {
  if (obj.elements) {
    const count = Math.max(1, obj.elements.length);
    return { w: Math.max(136, count * 52 + 16), h: 58 };
  }
  const fieldCount = Math.max(1, Object.keys(obj.fields).length);
  return { w: 148, h: fieldCount * 28 + 4 };
}

export const FramesObjectsDiagram: React.FC<Props> = ({
  event,
  selectedMemoryAddr,
  onSelectAddress,
  zoom,
  hideAutoDriver = true,
}) => {
  const layout = useMemo(() => {
    // 1. Place Stack Frames vertically on the left column (hiding __AutoExampleDriver harness by default)
    const frames: FrameBox[] = [];
    let frameCursorY = 48;

    const userFrames = hideAutoDriver
      ? event.callStack.filter(
          (f) =>
            !(f.file ?? '').startsWith('__AutoExampleDriver') &&
            !f.functionName.startsWith('__AutoExampleDriver')
        )
      : event.callStack;
    const orderedFrames = userFrames.length > 0 ? userFrames : [...event.callStack];
    const filteredDriver = hideAutoDriver && userFrames.length > 0 && userFrames.length < event.callStack.length;

    orderedFrames.forEach((frame, idx) => {
      const isTop = idx === orderedFrames.length - 1;
      const entries = Object.entries(frame.locals);
      const headerH = 28;
      const bodyH = Math.max(1, entries.length) * ROW_H + 10;
      const h = headerH + bodyH;
      const rows = entries.map(([name, val], rIdx) => {
        const isRef = typeof val === 'string' && val.startsWith('ref:0x') && Boolean(event.heap[val.slice(4)]);
        const refAddr = isRef ? (val as string).slice(4) : null;
        const rowY = frameCursorY + headerH + 6 + rIdx * ROW_H;
        return {
          name,
          display: refAddr ? '•' : formatRuntimeValue(val, event.heap).slice(0, 12),
          refAddr,
          dotX: FRAME_X + FRAME_W - 26,
          dotY: rowY + 12,
          rowY,
        };
      });

      frames.push({
        frameId: frame.frameId,
        title: `${frame.functionName}${frame.line ? `:${frame.line}` : ''}`,
        isTop,
        x: FRAME_X,
        y: frameCursorY,
        w: FRAME_W,
        h,
        rows,
      });

      frameCursorY += h + 18;
    });

    // 2. Order Heap Objects via BFS from Stack Frame references so linked chains cascade diagonally
    // (just like Python Tutor: Node(1) -> Node(2) -> Node(3) -> Node(4)) with zero overlapping boxes!
    const allHeapAddrs = Object.keys(event.heap);
    const placedMap = new Map<string, PlacedHeapBox>();
    const visited = new Set<string>();

    // Collect root refs from frames in declaration order
    const rootRefs: string[] = [];
    for (const fr of frames) {
      for (const r of fr.rows) {
        if (r.refAddr && !rootRefs.includes(r.refAddr)) {
          rootRefs.push(r.refAddr);
        }
      }
    }
    // Only include unreferenced heap objects if we didn't filter out __AutoExampleDriver boilerplate
    if (!filteredDriver || rootRefs.length === 0) {
      for (const addr of allHeapAddrs) {
        if (!rootRefs.includes(addr)) rootRefs.push(addr);
      }
    }

    // Track bounding boxes to guarantee ZERO overlap
    const occupied: Array<{ x: number; y: number; w: number; h: number }> = [];
    const collides = (x: number, y: number, w: number, h: number) =>
      occupied.some(
        (b) => x < b.x + b.w + 22 && x + w + 22 > b.x && y < b.y + b.h + 30 && y + h + 30 > b.y
      );

    const placeBox = (addr: string, prefX: number, prefY: number): PlacedHeapBox => {
      const obj = event.heap[addr];
      const { w, h } = computeHeapBoxSize(obj);
      let x = prefX;
      let y = prefY;
      let guard = 0;
      while (collides(x, y, w, h) && guard < 40) {
        y += 44;
        guard++;
      }
      occupied.push({ x, y, w, h });

      const fieldDotAnchors: Record<string, { x: number; y: number; targetAddr: string }> = {};
      const elementDotAnchors: Array<{ idx: number; x: number; y: number; targetAddr: string }> = [];

      if (obj.elements) {
        obj.elements.forEach((el, eIdx) => {
          if (typeof el === 'string' && el.startsWith('ref:0x') && event.heap[el.slice(4)]) {
            elementDotAnchors.push({
              idx: eIdx,
              x: x + 8 + eIdx * 52 + 24,
              y: y + 36,
              targetAddr: el.slice(4),
            });
          }
        });
      } else {
        Object.entries(obj.fields).forEach(([fk, fv], fIdx) => {
          if (typeof fv === 'string' && fv.startsWith('ref:0x') && event.heap[fv.slice(4)]) {
            fieldDotAnchors[fk] = {
              x: x + w - 26,
              y: y + fIdx * 28 + 16,
              targetAddr: fv.slice(4),
            };
          }
        });
      }

      const box: PlacedHeapBox = {
        addr,
        obj,
        x,
        y,
        w,
        h,
        fieldDotAnchors,
        elementDotAnchors,
      };
      placedMap.set(addr, box);
      return box;
    };

    let trackY = 56;
    for (const rootAddr of rootRefs) {
      if (visited.has(rootAddr) || !event.heap[rootAddr]) continue;

      // Walk linked chains (next) or tree branches (left/right) cleanly
      const queue: Array<{ addr: string; x: number; y: number }> = [
        { addr: rootAddr, x: HEAP_START_X, y: trackY },
      ];
      let maxTrackBottom = trackY + 70;

      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (visited.has(cur.addr) || !event.heap[cur.addr]) continue;
        visited.add(cur.addr);

        const placed = placeBox(cur.addr, cur.x, cur.y);
        maxTrackBottom = Math.max(maxTrackBottom, placed.y + placed.h + 36);

        const obj = placed.obj;
        if (obj.elements) {
          let childOffset = 0;
          for (const el of obj.elements) {
            if (typeof el === 'string' && el.startsWith('ref:0x')) {
              const target = el.slice(4);
              if (!visited.has(target) && event.heap[target]) {
                queue.push({
                  addr: target,
                  x: placed.x + childOffset * 170,
                  y: placed.y + placed.h + 44,
                });
                childOffset++;
              }
            }
          }
        } else {
          // Special diagonal cascade for linked-list `next` pointers (exact Screenshot 2 look!)
          const nextRef = obj.fields.next;
          const leftRef = obj.fields.left;
          const rightRef = obj.fields.right;

          if (typeof nextRef === 'string' && nextRef.startsWith('ref:0x')) {
            const target = nextRef.slice(4);
            if (!visited.has(target) && event.heap[target]) {
              queue.push({
                addr: target,
                x: placed.x + 116,
                y: placed.y + placed.h + 34,
              });
            }
          }
          if (typeof leftRef === 'string' && leftRef.startsWith('ref:0x')) {
            const target = leftRef.slice(4);
            if (!visited.has(target) && event.heap[target]) {
              queue.push({
                addr: target,
                x: placed.x + 185,
                y: placed.y + 12,
              });
            }
          }
          if (typeof rightRef === 'string' && rightRef.startsWith('ref:0x')) {
            const target = rightRef.slice(4);
            if (!visited.has(target) && event.heap[target]) {
              queue.push({
                addr: target,
                x: placed.x + 185,
                y: placed.y + placed.h + 46,
              });
            }
          }

          // Any other reference fields
          let otherIdx = 0;
          for (const [fk, fv] of Object.entries(obj.fields)) {
            if (fk === 'next' || fk === 'left' || fk === 'right') continue;
            if (typeof fv === 'string' && fv.startsWith('ref:0x')) {
              const target = fv.slice(4);
              if (!visited.has(target) && event.heap[target]) {
                queue.push({
                  addr: target,
                  x: placed.x + placed.w + 56,
                  y: placed.y + otherIdx * 86,
                });
                otherIdx++;
              }
            }
          }
        }
      }

      trackY = maxTrackBottom + 16;
    }

    const heapBoxes = Array.from(placedMap.values());

    // 3. Build curved SVG pointer edges (Frame -> Heap AND Heap -> Heap)
    const edges: Array<{
      id: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      kind: 'frame_to_heap' | 'heap_to_heap';
      label?: string;
    }> = [];

    for (const fr of frames) {
      for (const r of fr.rows) {
        if (r.refAddr) {
          const target = placedMap.get(r.refAddr);
          if (target) {
            edges.push({
              id: `f:${fr.frameId}:${r.name}:${r.refAddr}`,
              x1: r.dotX,
              y1: r.dotY,
              x2: target.x - 2,
              y2: target.y + 16,
              kind: 'frame_to_heap',
              label: r.name,
            });
          }
        }
      }
    }

    for (const box of heapBoxes) {
      for (const [fk, anchor] of Object.entries(box.fieldDotAnchors)) {
        const target = placedMap.get(anchor.targetAddr);
        if (target) {
          edges.push({
            id: `h:${box.addr}:${fk}:${anchor.targetAddr}`,
            x1: anchor.x,
            y1: anchor.y,
            x2: target.x - 2,
            y2: target.y + 16,
            kind: 'heap_to_heap',
            label: fk,
          });
        }
      }
      for (const elAnchor of box.elementDotAnchors) {
        const target = placedMap.get(elAnchor.targetAddr);
        if (target) {
          edges.push({
            id: `he:${box.addr}:${elAnchor.idx}:${elAnchor.targetAddr}`,
            x1: elAnchor.x,
            y1: elAnchor.y,
            x2: target.x - 2,
            y2: target.y + 16,
            kind: 'heap_to_heap',
          });
        }
      }
    }

    const maxHeapX = heapBoxes.reduce((m, b) => Math.max(m, b.x + b.w), HEAP_START_X + 260);
    const maxHeapY = heapBoxes.reduce((m, b) => Math.max(m, b.y + b.h), 220);
    const width = Math.max(700, maxHeapX + 56);
    const height = Math.max(260, frameCursorY + 32, maxHeapY + 48);

    return { frames, heapBoxes, edges, width, height };
  }, [event, hideAutoDriver]);

  const makeCurvePath = (x1: number, y1: number, x2: number, y2: number, kind: 'frame_to_heap' | 'heap_to_heap') => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    if (kind === 'heap_to_heap' && Math.abs(dx) < 80 && dy > 20) {
      // Neat downward-sweeping curve from `next` dot to cascaded next node
      const cx1 = x1 + 26;
      const cy1 = y1 + dy * 0.45;
      const cx2 = x2 - 28;
      const cy2 = y2 - dy * 0.15;
      return `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
    }
    const bend = Math.max(36, Math.min(120, Math.abs(dx) * 0.42));
    return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
  };

  return (
    <svg
      data-testid="visual-stage-svg"
      width={Math.round(layout.width * zoom)}
      height={Math.round(layout.height * zoom)}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      className="block select-none"
    >
      <defs>
        <marker
          id="pt-arrow-frame"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
        </marker>
        <marker
          id="pt-arrow-heap"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#a78bfa" />
        </marker>
      </defs>

      {/* Column Headers (matching Python Tutor Frames | Objects layout) */}
      <text
        x={FRAME_X + FRAME_W / 2}
        y={26}
        textAnchor="middle"
        className="fill-slate-600 dark:fill-slate-300 text-[13px] font-semibold"
      >
        Frames (Stack)
      </text>
      <text
        x={HEAP_START_X + 74}
        y={26}
        textAnchor="middle"
        className="fill-slate-600 dark:fill-slate-300 text-[13px] font-semibold"
      >
        Objects (Heap Memory)
      </text>
      <line
        x1={FRAME_X + FRAME_W + 32}
        y1={14}
        x2={FRAME_X + FRAME_W + 32}
        y2={layout.height - 16}
        className="stroke-slate-200 dark:stroke-slate-800"
        strokeDasharray="4 4"
      />

      {/* Stack Frames */}
      {layout.frames.map((frame) => (
        <g key={frame.frameId}>
          <rect
            x={frame.x}
            y={frame.y}
            width={frame.w}
            height={frame.h}
            rx={6}
            className={
              frame.isTop
                ? 'fill-sky-50/90 dark:fill-[#132038] stroke-sky-400/70 dark:stroke-cyan-500/60'
                : 'fill-slate-100/80 dark:fill-[#111827] stroke-slate-300 dark:stroke-slate-700'
            }
            strokeWidth={frame.isTop ? 1.6 : 1.1}
          />
          {/* Left accent bar on active frame */}
          <rect
            x={frame.x}
            y={frame.y}
            width={4}
            height={frame.h}
            rx={2}
            className={frame.isTop ? 'fill-cyan-500' : 'fill-slate-400 dark:fill-slate-600'}
          />
          <text
            x={frame.x + 12}
            y={frame.y + 19}
            className="fill-slate-800 dark:fill-slate-100 text-[12px] font-mono font-bold"
          >
            {frame.title}
          </text>
          <line
            x1={frame.x + 4}
            y1={frame.y + 27}
            x2={frame.x + frame.w}
            y2={frame.y + 27}
            className="stroke-slate-200 dark:stroke-slate-700/80"
          />

          {frame.rows.length === 0 ? (
            <text
              x={frame.x + 14}
              y={frame.y + 46}
              className="fill-slate-400 text-[11px] font-mono italic"
            >
              (no locals yet)
            </text>
          ) : (
            frame.rows.map((r) => (
              <g key={`${frame.frameId}:${r.name}`}>
                <text
                  x={frame.x + frame.w - 64}
                  y={r.rowY + 16}
                  textAnchor="end"
                  className="fill-slate-700 dark:fill-slate-200 text-[12px] font-mono font-medium"
                >
                  {r.name.slice(0, 14)}
                </text>
                <rect
                  x={frame.x + frame.w - 56}
                  y={r.rowY}
                  width={48}
                  height={23}
                  rx={3}
                  className="fill-white dark:fill-[#0B1120] stroke-slate-300 dark:stroke-slate-700"
                  strokeWidth={1}
                />
                {r.refAddr ? (
                  <circle cx={r.dotX} cy={r.dotY} r={3.5} className="fill-sky-500 dark:fill-cyan-400" />
                ) : (
                  <text
                    x={frame.x + frame.w - 32}
                    y={r.rowY + 15.5}
                    textAnchor="middle"
                    className="fill-slate-900 dark:fill-slate-100 text-[11.5px] font-mono font-semibold"
                  >
                    {r.display}
                  </text>
                )}
              </g>
            ))
          )}
        </g>
      ))}

      {/* Heap Objects */}
      {layout.heapBoxes.length === 0 ? (
        <text
          x={HEAP_START_X}
          y={74}
          className="fill-slate-400 text-[12px] font-mono italic"
        >
          No heap objects allocated yet at this step.
        </text>
      ) : (
        layout.heapBoxes.map((box) => {
          const isSelected = selectedMemoryAddr === box.addr;
          const isArray = Boolean(box.obj.elements);
          const fields = Object.entries(box.obj.fields);
          const isSimpleInstance = !isArray && fields.length === 0;

          return (
            <g
              key={box.addr}
              onClick={() => onSelectAddress(box.addr)}
              className="cursor-pointer"
            >
              {/* Instance header label above box (exact Python Tutor style + Heap address!) */}
              <text
                x={box.x}
                y={box.y - 6}
                className="fill-slate-600 dark:fill-slate-300 text-[11px] font-mono font-semibold"
              >
                {box.obj.type} instance
                <tspan className="fill-slate-400 dark:fill-slate-500 font-normal">
                  {' '}· {box.addr}
                </tspan>
              </text>

              {isSimpleInstance ? (
                <g>
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.w}
                    height={32}
                    rx={5}
                    className={
                      isSelected
                        ? 'fill-cyan-500/20 stroke-cyan-400'
                        : 'fill-amber-50 dark:fill-[#1D1B2F] stroke-amber-400/70 dark:stroke-violet-500/60'
                    }
                    strokeWidth={isSelected ? 2.2 : 1.2}
                  />
                  <text
                    x={box.x + box.w / 2}
                    y={box.y + 20}
                    textAnchor="middle"
                    className="fill-slate-800 dark:fill-slate-200 text-[11px] font-mono"
                  >
                    {box.obj.type}
                  </text>
                </g>
              ) : isArray ? (
                <g>
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.w}
                    height={box.h}
                    rx={5}
                    className={
                      isSelected
                        ? 'fill-cyan-500/20 stroke-cyan-400'
                        : 'fill-amber-50/90 dark:fill-[#1B1F33] stroke-amber-400/70 dark:stroke-violet-500/60'
                    }
                    strokeWidth={isSelected ? 2.2 : 1.25}
                  />
                  {(box.obj.elements ?? []).map((el, idx) => {
                    const cx = box.x + 8 + idx * 52;
                    const isRef = typeof el === 'string' && el.startsWith('ref:0x') && Boolean(event.heap[el.slice(4)]);
                    return (
                      <g key={idx}>
                        <text
                          x={cx + 24}
                          y={box.y + 15}
                          textAnchor="middle"
                          className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                        >
                          [{idx}]
                        </text>
                        <rect
                          x={cx}
                          y={box.y + 20}
                          width={46}
                          height={28}
                          rx={3}
                          className="fill-white dark:fill-[#0F172A] stroke-slate-300 dark:stroke-slate-700"
                        />
                        {isRef ? (
                          <circle cx={cx + 23} cy={box.y + 34} r={3.5} className="fill-violet-500 dark:fill-violet-400" />
                        ) : (
                          <text
                            x={cx + 23}
                            y={box.y + 38}
                            textAnchor="middle"
                            className="fill-slate-900 dark:fill-slate-100 text-[11.5px] font-mono font-semibold"
                          >
                            {formatRuntimeValue(el, event.heap).slice(0, 6)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              ) : (
                <g>
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.w}
                    height={box.h}
                    rx={5}
                    className={
                      isSelected
                        ? 'fill-cyan-500/20 stroke-cyan-400'
                        : 'fill-amber-50/95 dark:fill-[#1D1B30] stroke-amber-400/70 dark:stroke-amber-400/50'
                    }
                    strokeWidth={isSelected ? 2.2 : 1.3}
                  />
                  {fields.map(([fk, fv], fIdx) => {
                    const fy = box.y + 2 + fIdx * 28;
                    const isRef =
                      typeof fv === 'string' && fv.startsWith('ref:0x') && Boolean(event.heap[fv.slice(4)]);
                    const valDisplay =
                      fv === null
                        ? 'null'
                        : fv === undefined
                          ? 'undef'
                          : formatRuntimeValue(fv, event.heap).slice(0, 9);

                    return (
                      <g key={fk}>
                        {fIdx > 0 && (
                          <line
                            x1={box.x}
                            y1={fy}
                            x2={box.x + box.w}
                            y2={fy}
                            className="stroke-amber-300/70 dark:stroke-slate-700"
                          />
                        )}
                        <line
                          x1={box.x + 82}
                          y1={fy}
                          x2={box.x + 82}
                          y2={fy + 28}
                          className="stroke-amber-300/70 dark:stroke-slate-700"
                        />
                        <text
                          x={box.x + 74}
                          y={fy + 18}
                          textAnchor="end"
                          className="fill-slate-700 dark:fill-amber-200/90 text-[11.5px] font-mono font-semibold"
                        >
                          {fk.slice(0, 9)}
                        </text>
                        {isRef ? (
                          <circle
                            cx={box.x + box.w - 26}
                            cy={fy + 14}
                            r={3.5}
                            className="fill-violet-600 dark:fill-violet-400"
                          />
                        ) : (
                          <text
                            x={box.x + 82 + (box.w - 82) / 2}
                            y={fy + 18}
                            textAnchor="middle"
                            className="fill-slate-900 dark:fill-slate-100 text-[12px] font-mono font-bold"
                          >
                            {valDisplay}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              )}
            </g>
          );
        })
      )}

      {/* Smooth Pointer Arrows rendered on top so arrowheads stay crisp */}
      {layout.edges.map((edge) => (
        <path
          key={edge.id}
          d={makeCurvePath(edge.x1, edge.y1, edge.x2, edge.y2, edge.kind)}
          fill="none"
          stroke={edge.kind === 'frame_to_heap' ? '#38bdf8' : '#a78bfa'}
          strokeWidth={1.7}
          markerEnd={edge.kind === 'frame_to_heap' ? 'url(#pt-arrow-frame)' : 'url(#pt-arrow-heap)'}
        />
      ))}
    </svg>
  );
};
