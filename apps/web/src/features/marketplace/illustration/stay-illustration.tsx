import { useId, type ReactNode } from 'react';
import { describeFacade, facadeSpec, IRON, mix, type FacadeInput, type FacadeSpec } from './facade';

const W = 240;
const H = 180;
const GROUND = 164;
const GROUND_FLOOR = 28;
const MARGIN = 7;
/** How far the street continues beyond the 240-wide design box, for wider crops. */
const EXTENT = 160;

/** Height of each roof above the top floor, used to frame the drawing around the building. */
const ROOF_HEIGHT: Record<FacadeSpec['roof'], number> = {
  'step-gable': 36,
  'bell-gable': 34,
  'neck-gable': 35,
  mansard: 33,
  'tiled-eave': 13,
  parapet: 12,
  cornice: 13,
  slate: 27,
  'flat-solar': 18,
};

/**
 * Frames a 4:3 view around the building: roof plus a little sky at the top, the pavement at the
 * bottom, a slice of the neighbours at the sides. Low buildings get a closer crop, so every
 * property fills its thumbnail about equally.
 */
function frame(spec: FacadeSpec, g: Geometry): string {
  const pad = 20;
  const roofTop = g.top - ROOF_HEIGHT[spec.roof];
  let height = H - (roofTop - pad);
  let width = (height * 4) / 3;
  const minWidth = g.width + 2 * pad + 16;
  if (width < minWidth) {
    width = minWidth;
    height = (width * 3) / 4;
  }
  const cx = g.x0 + g.width / 2;
  const r = (n: number) => Math.round(n * 10) / 10;
  return `${r(cx - width / 2)} ${r(H - height)} ${r(width)} ${r(height)}`;
}

interface Geometry {
  x0: number;
  x1: number;
  width: number;
  top: number;
  bayWidth: number;
  floorHeight: number;
  /** Top y of upper floor `f` (0 = top floor). */
  floorTop: (f: number) => number;
  bayX: (b: number) => number;
}

function geometry(spec: FacadeSpec): Geometry {
  const bayWidth = spec.city.bayWidth;
  const floorHeight = spec.city.floorHeight;
  const width = spec.bays * bayWidth + 2 * MARGIN;
  const x0 = Math.round((W - width) / 2) + spec.offset;
  const top = GROUND - GROUND_FLOOR - (spec.floors - 1) * floorHeight;
  return {
    x0,
    x1: x0 + width,
    width,
    top,
    bayWidth,
    floorHeight,
    floorTop: (f) => top + f * floorHeight,
    bayX: (b) => x0 + MARGIN + b * bayWidth,
  };
}

function windowBox(spec: FacadeSpec, g: Geometry, f: number, b: number) {
  const kind = spec.city.window;
  const ww = Math.round(g.bayWidth * (kind === 'sliding' ? 0.74 : kind === 'square' ? 0.44 : 0.46));
  const wh = Math.round(g.floorHeight * (kind === 'square' ? 0.56 : 0.66));
  const x = g.bayX(b) + (g.bayWidth - ww) / 2;
  const y = g.floorTop(f) + Math.round((g.floorHeight - wh) * (kind === 'sliding' ? 0.6 : 0.45));
  return { x, y, w: ww, h: wh };
}

function Neighbour({
  side,
  colour,
  floors,
  spec,
  g,
}: {
  side: 'left' | 'right';
  colour: string;
  floors: number;
  spec: FacadeSpec;
  g: Geometry;
}) {
  const fill = mix(colour, spec.city.sky, 0.55);
  const windowFill = mix(spec.city.glass, spec.city.sky, 0.55);
  const x = side === 'left' ? -EXTENT : g.x1;
  const width = side === 'left' ? g.x0 + EXTENT : W - g.x1 + EXTENT;
  const top = GROUND - GROUND_FLOOR - (floors - 1) * 22;
  const windows: ReactNode[] = [];
  for (let f = 0; f < floors - 1; f++) {
    for (let col = 0; col < 8; col++) {
      const wx = side === 'left' ? g.x0 - 18 - col * 22 : g.x1 + 9 + col * 22;
      if (wx < -100 || wx > W + 100) continue; // beyond any crop
      windows.push(<rect key={`${f}-${col}`} x={wx} y={top + f * 22 + 6} width={9} height={13} />);
    }
  }
  return (
    <g>
      <rect x={x} y={top} width={width} height={GROUND - top} fill={fill} />
      <g fill={windowFill}>{windows}</g>
    </g>
  );
}

function Roof({ spec, g }: { spec: FacadeSpec; g: Geometry }) {
  const { x0, x1, width, top } = g;
  const wall = spec.wall.colour;
  const trim = spec.city.trim;
  const roof = spec.city.roofColour;
  const mid = x0 + width / 2;
  switch (spec.roof) {
    case 'step-gable': {
      const steps = 3;
      const stepW = width / (2 * steps + 1.2);
      const stepH = 9;
      let d = `M${x0} ${top}`;
      for (let i = 0; i < steps; i++) {
        d += ` V${top - stepH * (i + 1)} H${x0 + stepW * (i + 1)}`;
      }
      d += ` V${top - stepH * (steps + 1)} H${x1 - stepW * steps}`;
      for (let i = steps; i > 0; i--) {
        d += ` V${top - stepH * i} H${x1 - stepW * (i - 1)}`;
      }
      d += ` V${top} Z`;
      return (
        <g>
          <path d={d} fill={wall} />
          <rect x={mid - 5} y={top - 24} width={10} height={13} fill={trim} />
          <rect x={mid - 3.5} y={top - 22.5} width={7} height={10} fill={spec.city.glass} />
          <rect x={mid - 1.5} y={top - 33} width={3} height={7} fill={IRON} />
        </g>
      );
    }
    case 'bell-gable': {
      const shoulder = width * 0.2;
      const peak = top - 34;
      const d = `M${x0} ${top} C${x0} ${top - 10} ${x0 + shoulder} ${top - 8} ${x0 + shoulder} ${top - 18}
        C${x0 + shoulder} ${peak} ${x1 - shoulder} ${peak} ${x1 - shoulder} ${top - 18}
        C${x1 - shoulder} ${top - 8} ${x1} ${top - 10} ${x1} ${top} Z`;
      return (
        <g>
          <path d={d} fill={wall} />
          <path d={d} fill="none" stroke={trim} strokeWidth={2} />
          <circle cx={mid} cy={top - 16} r={5} fill={trim} />
          <circle cx={mid} cy={top - 16} r={3.4} fill={spec.city.glass} />
        </g>
      );
    }
    case 'neck-gable': {
      const neck = width * 0.34;
      const d = `M${x0} ${top} V${top - 6} Q${mid - neck} ${top - 6} ${mid - neck / 2} ${top - 16}
        V${top - 32} H${mid + neck / 2} V${top - 16} Q${mid + neck} ${top - 6} ${x1} ${top - 6} V${top} Z`;
      return (
        <g>
          <path d={d} fill={wall} />
          <rect x={mid - neck / 2 - 2} y={top - 35} width={neck + 4} height={4} fill={trim} />
          <rect x={mid - 4} y={top - 28} width={8} height={11} fill={trim} />
          <rect x={mid - 2.5} y={top - 26.5} width={5} height={8} fill={spec.city.glass} />
        </g>
      );
    }
    case 'mansard': {
      const h = 24;
      const dormers: ReactNode[] = [];
      for (let b = 0; b < spec.bays; b++) {
        const cx = g.bayX(b) + g.bayWidth / 2;
        dormers.push(
          <g key={b}>
            <rect x={cx - 5.5} y={top - h + 5} width={11} height={14} fill={trim} />
            <path
              d={`M${cx - 7} ${top - h + 6} L${cx} ${top - h - 1} L${cx + 7} ${top - h + 6} Z`}
              fill={roof}
            />
            <rect x={cx - 3.5} y={top - h + 7} width={7} height={11} fill={spec.city.glass} />
          </g>,
        );
      }
      return (
        <g>
          <rect
            x={x0 + 10}
            y={top - h - 9}
            width={7}
            height={12}
            fill={mix(roof, '#000000', 0.15)}
          />
          <rect
            x={x1 - 22}
            y={top - h - 7}
            width={9}
            height={10}
            fill={mix(roof, '#000000', 0.15)}
          />
          <path
            d={`M${x0 - 2} ${top} L${x0 + 6} ${top - h} H${x1 - 6} L${x1 + 2} ${top} Z`}
            fill={roof}
          />
          {dormers}
          <rect x={x0 - 3} y={top - 2} width={width + 6} height={4} fill={trim} />
        </g>
      );
    }
    case 'tiled-eave':
      return (
        <g>
          <path d={`M${x0 - 6} ${top} L${mid} ${top - 13} L${x1 + 6} ${top} Z`} fill={roof} />
          <rect
            x={x0 - 7}
            y={top - 1}
            width={width + 14}
            height={5}
            fill={mix(roof, '#000000', 0.2)}
          />
          <rect x={x0 - 7} y={top + 4} width={width + 14} height={2} fill={spec.city.trim} />
        </g>
      );
    case 'parapet': {
      const posts: ReactNode[] = [];
      for (let x = x0 + 4; x < x1 - 3; x += 6) {
        posts.push(<rect key={x} x={x} y={top - 9} width={2.5} height={7} />);
      }
      return (
        <g fill={trim}>
          <rect x={x0 - 2} y={top - 3} width={width + 4} height={4} />
          <rect x={x0 - 2} y={top - 12} width={width + 4} height={3} />
          {posts}
        </g>
      );
    }
    case 'cornice':
      return (
        <g>
          <rect
            x={x0}
            y={top - 10}
            width={width}
            height={10}
            fill={mix(spec.wall.colour, '#000000', 0.08)}
          />
          <rect x={x0 - 4} y={top - 13} width={width + 8} height={4} fill={trim} />
          <rect x={x0 - 2} y={top - 2} width={width + 4} height={3} fill={trim} />
        </g>
      );
    case 'slate':
      return (
        <g>
          <path
            d={`M${x0} ${top} L${x0 + 12} ${top - 20} H${x1 - 12} L${x1} ${top} Z`}
            fill={roof}
          />
          <rect x={x0 + 18} y={top - 27} width={7} height={9} fill={mix(roof, '#000000', 0.15)} />
          <rect x={x0 - 4} y={top - 3} width={width + 8} height={5} fill={trim} />
        </g>
      );
    case 'flat-solar':
      return (
        <g>
          <rect x={x0 - 2} y={top - 3} width={width + 4} height={4} fill={roof} />
          <g transform={`translate(${x1 - 30} ${top - 14})`}>
            <path d="M0 11 L5 0 H19 L14 11 Z" fill="#3c4f63" />
            <rect x={3} y={-4} width={17} height={5} rx={2.5} fill="#d9d6cf" />
            <rect x={15} y={1} width={1.5} height={10} fill={IRON} />
          </g>
        </g>
      );
  }
}

function Window({
  spec,
  box,
  state,
  railingId,
}: {
  spec: FacadeSpec;
  box: { x: number; y: number; w: number; h: number };
  state: FacadeSpec['windows'][number][number];
  railingId: string;
}) {
  const { x, y, w, h } = box;
  const trim = spec.city.trim;
  const glass = spec.city.glass;
  const parts: ReactNode[] = [
    <rect key="frame" x={x - 1.5} y={y - 1.5} width={w + 3} height={h + 3} fill={trim} />,
  ];
  if (state === 'shutters-closed') {
    parts.push(<rect key="shut" x={x} y={y} width={w} height={h} fill={spec.accent} />);
    for (let i = 1; i < 4; i++) {
      parts.push(
        <rect
          key={`slat${i}`}
          x={x}
          y={y + (h * i) / 4}
          width={w}
          height={0.8}
          fill={mix(spec.accent, '#000000', 0.3)}
        />,
      );
    }
    return <g>{parts}</g>;
  }
  parts.push(<rect key="glass" x={x} y={y} width={w} height={h} fill={glass} />);
  if (state === 'curtain') {
    parts.push(
      <rect key="curtain" x={x} y={y} width={w} height={h * 0.35} fill={mix(trim, glass, 0.15)} />,
    );
  }
  if (spec.city.window === 'sliding') {
    parts.push(<rect key="mullion" x={x + w / 2 - 0.6} y={y} width={1.2} height={h} fill={trim} />);
  } else {
    parts.push(
      <rect key="mv" x={x + w / 2 - 0.6} y={y} width={1.2} height={h} fill={trim} />,
      <rect key="mh" x={x} y={y + h * 0.38} width={w} height={1.2} fill={trim} />,
    );
  }
  if (state === 'shutters-open') {
    parts.push(
      <rect
        key="sl"
        x={x - 1.5 - w / 2}
        y={y - 1}
        width={w / 2 - 0.5}
        height={h + 2}
        fill={spec.accent}
      />,
      <rect
        key="sr"
        x={x + w + 2}
        y={y - 1}
        width={w / 2 - 0.5}
        height={h + 2}
        fill={spec.accent}
      />,
    );
  }
  if (state === 'plant') {
    parts.push(
      <circle key="p1" cx={x + w * 0.3} cy={y + h - 2} r={2.6} fill="#5d7f4c" />,
      <circle key="p2" cx={x + w * 0.62} cy={y + h - 3} r={3.2} fill="#4c6e3f" />,
    );
  }
  if (spec.balcony === 'each') {
    parts.push(
      <rect key="slab" x={x - 4} y={y + h} width={w + 8} height={2} fill={trim} />,
      <rect
        key="rail"
        x={x - 3}
        y={y + h - 7}
        width={w + 6}
        height={7}
        fill={`url(#${railingId})`}
      />,
      <rect key="railtop" x={x - 3} y={y + h - 7.5} width={w + 6} height={1.2} fill={IRON} />,
    );
  }
  if (spec.propertyType === 'guesthouse') {
    parts.push(
      <rect key="box" x={x - 1} y={y + h + 1} width={w + 2} height={3} fill="#6b4a32" />,
      <circle key="f1" cx={x + 2} cy={y + h} r={1.6} fill="#c8475a" />,
      <circle key="f2" cx={x + w / 2} cy={y + h - 0.5} r={1.8} fill="#e08a3c" />,
      <circle key="f3" cx={x + w - 2} cy={y + h} r={1.6} fill="#c8475a" />,
    );
  }
  return <g>{parts}</g>;
}

function GroundFloor({ spec, g }: { spec: FacadeSpec; g: Geometry }) {
  const top = GROUND - GROUND_FLOOR;
  const parts: ReactNode[] = [];
  const plinth = mix(spec.wall.colour, '#000000', 0.1);
  parts.push(
    <rect key="plinth" x={g.x0} y={top} width={g.width} height={GROUND_FLOOR} fill={plinth} />,
  );
  if (spec.city.cornices || spec.roof === 'mansard') {
    parts.push(
      <rect
        key="band"
        x={g.x0 - 1}
        y={top - 2}
        width={g.width + 2}
        height={3}
        fill={spec.city.trim}
      />,
    );
  }
  const awningBay = spec.breakfastAwning ? (spec.doorBay === 0 ? spec.bays - 1 : 0) : -1;
  for (let b = 0; b < spec.bays; b++) {
    const bx = g.bayX(b);
    if (b === spec.doorBay) {
      const dw = Math.round(g.bayWidth * 0.62);
      const dx = bx + (g.bayWidth - dw) / 2;
      const dh = GROUND_FLOOR - 6;
      const arched =
        spec.city.label === 'Rome' || spec.city.label === 'Vienna' || spec.city.label === 'Berlin';
      parts.push(
        <rect
          key="dframe"
          x={dx - 1.5}
          y={GROUND - dh - 1.5}
          width={dw + 3}
          height={dh + 1.5}
          fill={spec.city.trim}
        />,
        arched ? (
          <path
            key="door"
            d={`M${dx} ${GROUND} V${GROUND - dh + dw / 2} A${dw / 2} ${dw / 2} 0 0 1 ${dx + dw} ${GROUND - dh + dw / 2} V${GROUND} Z`}
            fill={spec.door}
          />
        ) : (
          <rect key="door" x={dx} y={GROUND - dh} width={dw} height={dh} fill={spec.door} />
        ),
        <rect
          key="dlight"
          x={dx + dw / 2 - 0.6}
          y={GROUND - dh + 3}
          width={1.2}
          height={dh - 3}
          fill={mix(spec.door, '#000000', 0.35)}
        />,
      );
      if (spec.propertyType === 'hotel') {
        parts.push(
          <rect
            key="canopy"
            x={dx - 6}
            y={GROUND - dh - 7}
            width={dw + 12}
            height={5}
            fill={spec.accent}
          />,
          <rect
            key="canopy-edge"
            x={dx - 6}
            y={GROUND - dh - 2}
            width={dw + 12}
            height={1.2}
            fill={mix(spec.accent, '#000000', 0.3)}
          />,
        );
      }
      if (!spec.stepFree) {
        parts.push(
          <rect
            key="step1"
            x={dx - 2}
            y={GROUND}
            width={dw + 4}
            height={2.5}
            fill={mix(spec.city.ground, '#ffffff', 0.35)}
          />,
          <rect
            key="step2"
            x={dx - 4}
            y={GROUND + 2.5}
            width={dw + 8}
            height={2.5}
            fill={mix(spec.city.ground, '#ffffff', 0.2)}
          />,
        );
      }
      continue;
    }
    const ww = Math.round(g.bayWidth * (b === awningBay ? 0.78 : 0.5));
    const wx = bx + (g.bayWidth - ww) / 2;
    parts.push(
      <rect
        key={`gwf${b}`}
        x={wx - 1.5}
        y={top + 6.5}
        width={ww + 3}
        height={GROUND_FLOOR - 10}
        fill={spec.city.trim}
      />,
      <rect
        key={`gw${b}`}
        x={wx}
        y={top + 8}
        width={ww}
        height={GROUND_FLOOR - 13}
        fill={spec.city.glass}
      />,
    );
    if (b === awningBay) {
      const stripes: ReactNode[] = [];
      for (let i = 0; i < 4; i++) {
        stripes.push(
          <path
            key={i}
            d={`M${wx - 4 + ((ww + 8) * i) / 4} ${top + 2} h${(ww + 8) / 8} l-1 7 h-${(ww + 8) / 8} Z`}
            fill={mix(spec.accent, '#ffffff', 0.75)}
          />,
        );
      }
      parts.push(
        <path
          key="awning"
          d={`M${wx - 4} ${top + 2} H${wx + ww + 4} L${wx + ww + 6} ${top + 9} H${wx - 6} Z`}
          fill={spec.accent}
        />,
        <g key="stripes">{stripes}</g>,
      );
    }
  }
  return <g>{parts}</g>;
}

function UpperFloors({ spec, g, railingId }: { spec: FacadeSpec; g: Geometry; railingId: string }) {
  const parts: ReactNode[] = [];
  const upper = spec.floors - 1;
  for (let f = 0; f < upper; f++) {
    const floorTop = g.floorTop(f);
    if (spec.city.cornices && f > 0) {
      parts.push(
        <rect
          key={`c${f}`}
          x={g.x0}
          y={floorTop - 1}
          width={g.width}
          height={1.6}
          fill={mix(spec.wall.colour, spec.city.trim, 0.6)}
        />,
      );
    }
    if (spec.balcony === 'slab') {
      const y = floorTop + g.floorHeight - 3;
      parts.push(
        <rect
          key={`slab${f}`}
          x={g.x0 - 5}
          y={y}
          width={g.width + 10}
          height={3}
          fill={mix(spec.wall.colour, '#000000', 0.08)}
        />,
        <rect
          key={`rail${f}`}
          x={g.x0 - 4}
          y={y - 7}
          width={g.width + 8}
          height={7}
          fill={`url(#${railingId})`}
        />,
        <rect
          key={`railtop${f}`}
          x={g.x0 - 4}
          y={y - 7.5}
          width={g.width + 8}
          height={1.2}
          fill={IRON}
        />,
      );
    }
    const pediments = spec.city.label === 'Vienna' && f === upper - 1;
    for (let b = 0; b < spec.bays; b++) {
      if (pediments) {
        const box = windowBox(spec, g, f, b);
        parts.push(
          <path
            key={`ped${b}`}
            d={`M${box.x - 3} ${box.y - 2} L${box.x + box.w / 2} ${box.y - 7} L${box.x + box.w + 3} ${box.y - 2} Z`}
            fill={spec.city.trim}
          />,
        );
      }
      parts.push(
        <Window
          key={`w${f}-${b}`}
          spec={spec}
          box={windowBox(spec, g, f, b)}
          state={spec.windows[f]?.[b] ?? 'plain'}
          railingId={railingId}
        />,
      );
    }
    if (spec.balcony === 'slab' && (f + spec.bays) % 2 === 0) {
      // Fabric awnings over some balconies, the usual sun protection.
      const y = floorTop + 1;
      parts.push(
        <path
          key={`awn${f}`}
          d={`M${g.x0 + 4} ${y} H${g.x1 - 4} L${g.x1 - 1} ${y + 7} H${g.x0 + 1} Z`}
          fill={spec.accent}
        />,
      );
    }
    if (spec.balcony === 'continuous' && (f === upper - 1 - 1 || f === 1) && upper > 2) {
      const y = floorTop + g.floorHeight - 2;
      parts.push(
        <rect
          key={`cb${f}`}
          x={g.x0 - 3}
          y={y}
          width={g.width + 6}
          height={2.5}
          fill={spec.city.trim}
        />,
        <rect
          key={`cr${f}`}
          x={g.x0 - 2}
          y={y - 7}
          width={g.width + 4}
          height={7}
          fill={`url(#${railingId})`}
        />,
        <rect
          key={`crt${f}`}
          x={g.x0 - 2}
          y={y - 7.5}
          width={g.width + 4}
          height={1.2}
          fill={IRON}
        />,
      );
    }
  }
  return <g>{parts}</g>;
}

function Bikes({ x }: { x: number }) {
  const bike = (bx: number, key: string) => (
    <g key={key} fill="none" stroke={IRON} strokeWidth={1.2}>
      <circle cx={bx} cy={GROUND + 5} r={4} />
      <circle cx={bx + 13} cy={GROUND + 5} r={4} />
      <path
        d={`M${bx} ${GROUND + 5} L${bx + 5} ${GROUND - 2} H${bx + 11} L${bx + 13} ${GROUND + 5} M${bx + 5} ${GROUND - 2} L${bx + 7} ${GROUND + 5} L${bx + 11} ${GROUND - 2} M${bx + 4} ${GROUND - 4} h3 M${bx + 10} ${GROUND - 4} h3`}
      />
    </g>
  );
  return <g>{[bike(x, 'a'), bike(x + 19, 'b')]}</g>;
}

export interface StayIllustrationProps {
  stay: FacadeInput;
  className?: string;
  /**
   * Decorative (default) when the stay's name is right next to it. Set false where the drawing
   * stands on its own; it then gets a text alternative describing the building.
   */
  decorative?: boolean;
}

/** An original drawing of the property's street front. Pure SVG, no image requests. */
export function StayIllustration({ stay, className, decorative = true }: StayIllustrationProps) {
  const spec = facadeSpec(stay);
  const g = geometry(spec);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const railingId = `rail-${uid}`;
  const tileId = `tile-${uid}`;
  const wallFill = spec.wall.tiles ? `url(#${tileId})` : spec.wall.colour;
  const bikeX = spec.doorBay === 0 ? g.x1 - 40 : g.x0 + 4;

  return (
    <svg
      viewBox={frame(spec, g)}
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMax slice"
      className={className}
      {...(decorative
        ? { 'aria-hidden': true, focusable: false }
        : { role: 'img', 'aria-label': describeFacade(spec) })}
    >
      <defs>
        <pattern id={railingId} width="3" height="7" patternUnits="userSpaceOnUse">
          <rect x="0" y="0" width="1" height="7" fill={IRON} />
        </pattern>
        {spec.wall.tiles ? (
          <pattern id={tileId} width="6" height="6" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill={spec.wall.colour} />
            <path d="M3 0.8 L5.2 3 L3 5.2 L0.8 3 Z" fill={spec.wall.tiles} opacity="0.55" />
          </pattern>
        ) : null}
      </defs>
      <rect
        x={-EXTENT}
        y={-EXTENT}
        width={W + 2 * EXTENT}
        height={H + EXTENT}
        fill={spec.city.sky}
      />
      <rect
        x={-EXTENT}
        y={GROUND}
        width={W + 2 * EXTENT}
        height={H - GROUND}
        fill={spec.city.ground}
      />
      <rect
        x={-EXTENT}
        y={GROUND}
        width={W + 2 * EXTENT}
        height={1.5}
        fill={mix(spec.city.ground, '#000000', 0.18)}
      />
      <Neighbour side="left" spec={spec} g={g} {...spec.neighbours.left} />
      <Neighbour side="right" spec={spec} g={g} {...spec.neighbours.right} />
      <Roof spec={spec} g={g} />
      <rect x={g.x0} y={g.top} width={g.width} height={GROUND - g.top} fill={wallFill} />
      <UpperFloors spec={spec} g={g} railingId={railingId} />
      <GroundFloor spec={spec} g={g} />
      {spec.propertyType === 'hostel' ? <Bikes x={bikeX} /> : null}
    </svg>
  );
}
