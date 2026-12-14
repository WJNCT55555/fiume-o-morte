import React, { useState } from 'react';
import { HarpLaw, LawCategory } from './types';
import {
  HarpSilhouette,
  HarpStringGeometry,
  CampaignMetrics,
} from './geometry';

interface ArtDecoHarpCanvasProps {
  t: (key: string, vars?: Record<string, number | string>) => string;
  laws: HarpLaw[];
  geometry: HarpStringGeometry[];
  activeLevels: Record<string, 1 | 2 | 3 | 4>;
  selectedLawId: string;
  silhouette: HarpSilhouette;
  lineWeight: number;
  glowIntensity: number;
  metrics: CampaignMetrics;
  lastPluckedStringId: string | null;
  onSelectLaw: (lawId: string) => void;
  onSelectLawLevel: (lawId: string, level: 1 | 2 | 3 | 4) => void;
  muted?: boolean;
  onToggleMute?: () => void;
}

const CATEGORY_COLORS: Record<
  LawCategory,
  { stroke: string; nodeFill: string; labelKey: string }
> = {
  CIVIC: {
    stroke: '#F2D06B',
    nodeFill: '#D4AF37',
    labelKey: 'leg.chapterCivic',
  },
  LABOUR: {
    stroke: '#E5B869',
    nodeFill: '#C59B27',
    labelKey: 'leg.chapterLabour',
  },
  STATE: {
    stroke: '#DFB15B',
    nodeFill: '#B8860B',
    labelKey: 'leg.chapterState',
  },
};

export const ArtDecoHarpCanvas: React.FC<ArtDecoHarpCanvasProps> = ({
  t,
  laws,
  geometry,
  activeLevels,
  selectedLawId,
  silhouette,
  lineWeight,
  metrics,
  lastPluckedStringId,
  onSelectLaw,
  onSelectLawLevel,
  muted = false,
  onToggleMute,
}) => {
  const [hoveredStringId, setHoveredStringId] = useState<string | null>(null);
  const [hoveredNode, setHoveredNode] = useState<{
    lawId: string;
    level: 1 | 2 | 3 | 4;
  } | null>(null);

  const strokeScale = Math.max(0.8, Math.min(1.5, lineWeight));

  /**
   * Catmull-Rom to Cubic Bézier spline that passes through the EXACT coordinate
   * of every point in `pts` continuously with zero polygonal kinks.
   */
  const buildInterpolatingSpline = (
    pts: { x: number; y: number }[],
    movePrefix = true
  ) => {
    if (pts.length === 0) return '';
    if (pts.length === 1) {
      return movePrefix ? `M ${pts[0].x} ${pts[0].y}` : `L ${pts[0].x} ${pts[0].y}`;
    }
    let d = movePrefix ? `M ${pts[0].x} ${pts[0].y}` : `L ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];

      const cp1x = Math.round((p1.x + (p2.x - p0.x) / 6) * 10) / 10;
      const cp1y = Math.round((p1.y + (p2.y - p0.y) / 6) * 10) / 10;
      const cp2x = Math.round((p2.x - (p3.x - p1.x) / 6) * 10) / 10;
      const cp2y = Math.round((p2.y - (p3.y - p1.y) / 6) * 10) / 10;

      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
    return d;
  };

  /**
   * Builds a closed, smooth 2D/3D band from upperPts (left->right) and lowerPts (left->right)
   * using smooth cubic Bézier curves on both edges.
   */
  const buildSmoothClosedBand = (
    upperPts: { x: number; y: number }[],
    lowerPts: { x: number; y: number }[]
  ) => {
    if (upperPts.length === 0 || lowerPts.length === 0) return '';
    const forward = buildInterpolatingSpline(upperPts, true);
    const backward = buildInterpolatingSpline([...lowerPts].reverse(), false);
    return `${forward} ${backward} Z`;
  };

  const firstG = geometry[0];
  const lastG = geometry[geometry.length - 1];

  // ============================================================================
  // PURE 2D ORTHOGRAPHIC S-CURVE HARMONIC NECK (Collo d'Arpa)
  // Emerges horizontally from the Right Side of the Left Column Capital (x=142)
  // and sweeps cleanly to the Right Shoulder Scroll (x=878).
  // ============================================================================
  const neckTopEdgePts = [
    { x: 142, y: firstG.topY - 15 },
    ...geometry.map((g) => ({ x: g.x, y: g.topY - 15 })),
    { x: 878, y: lastG.topY - 13 },
  ];
  const neckUpperInlayPts = [
    { x: 142, y: firstG.topY - 10 },
    ...geometry.map((g) => ({ x: g.x, y: g.topY - 10 })),
    { x: 878, y: lastG.topY - 9 },
  ];
  const neckPinCenterPts = [
    { x: 142, y: firstG.topY },
    ...geometry.map((g) => ({ x: g.x, y: g.topY })),
    { x: 878, y: lastG.topY },
  ];
  const neckLowerInlayPts = [
    { x: 142, y: firstG.topY + 10 },
    ...geometry.map((g) => ({ x: g.x, y: g.topY + 10 })),
    { x: 876, y: lastG.topY + 9 },
  ];
  const neckBottomEdgePts = [
    { x: 142, y: firstG.topY + 15 },
    ...geometry.map((g) => ({ x: g.x, y: g.topY + 15 })),
    { x: 874, y: lastG.topY + 13 },
  ];

  const neckBodyBand = buildSmoothClosedBand(neckTopEdgePts, neckBottomEdgePts);
  const neckTopEdgeLine = buildInterpolatingSpline(neckTopEdgePts);
  const neckUpperInlayLine = buildInterpolatingSpline(neckUpperInlayPts);
  const neckPinCenterLine = buildInterpolatingSpline(neckPinCenterPts);
  const neckLowerInlayLine = buildInterpolatingSpline(neckLowerInlayPts);
  const neckBottomEdgeLine = buildInterpolatingSpline(neckBottomEdgePts);

  // ============================================================================
  // PURE 2D ORTHOGRAPHIC DIAGONAL SOUNDBOARD & TAPERED SOUNDBOX (Cassa Armonica)
  // For CONCERT_ARCH & DECO_ZIGGURAT:
  // - Extends all the way down to rest FLUSH along y=508 on the shared Horizontal
  //   Pedestal Base (x=142..236), right alongside the Left Column (x=106..142)!
  // - Upper Soundboard Edge meets the right side of the Left Column cleanly at x=142.
  // ============================================================================
  // Extend collinearly from String I (x=184) to the Left Column (x=142) and from String XI (x=844) to Right Knee (x=876)
  const leftSlope = ( geometry[1].bottomY - firstG.bottomY ) / ( geometry[1].x - firstG.x );
  const rightSlope = ( lastG.bottomY - geometry[geometry.length - 2].bottomY ) / ( lastG.x - geometry[geometry.length - 2].x );

  const colMeetEyeletY = Math.round(firstG.bottomY - leftSlope * (firstG.x - 142));
  const kneeMeetEyeletY = Math.round(lastG.bottomY + rightSlope * (876 - lastG.x));

  // 1) 2D Soundboard Top Moulding Band (Tavola Armonica) where the 11 strings anchor
  const soundboardTopEdgePts = [
    { x: 142, y: colMeetEyeletY - 11 },
    ...geometry.map((g) => ({ x: g.x, y: g.bottomY - 11 })),
    { x: 876, y: kneeMeetEyeletY - 10 },
  ];
  const soundboardEyeletPts = [
    { x: 142, y: colMeetEyeletY },
    ...geometry.map((g) => ({ x: g.x, y: g.bottomY })),
    { x: 876, y: kneeMeetEyeletY },
  ];
  const soundboardDividerPts = [
    { x: 142, y: colMeetEyeletY + 11 },
    ...geometry.map((g) => ({ x: g.x, y: g.bottomY + 11 })),
    { x: 878, y: kneeMeetEyeletY + 10 },
  ];

  // 2) 2D Tapered Resonator Body (Cassa di Risonanza) below the Soundboard Divider:
  //    Forms a crisp, un-kinked 2D Orthographic Tapered Wedge whose bottom end rests FLUSH
  //    along the Horizontal Pedestal Cornice (y=508, from x=142 to x=236) right beside the Left Column,
  //    and whose outer back edge runs in a clean straight line from (x=236, y=508) to (x=890, y=kneeMeetEyeletY + 28).
  const pedestalTopY = 508;
  const outerStartX = 236;
  const outerEndX = 890;
  const outerEndY = kneeMeetEyeletY + 28;

  // Helper to get the exact Y on the straight outer back edge for any X >= outerStartX
  const getOuterBackY = (xVal: number) => {
    if (xVal <= outerStartX) return pedestalTopY;
    const u = (xVal - outerStartX) / (outerEndX - outerStartX);
    return Math.round((pedestalTopY + u * (outerEndY - pedestalTopY)) * 10) / 10;
  };

  const soundboardBand = buildSmoothClosedBand(
    soundboardTopEdgePts,
    soundboardDividerPts
  );

  // Build the 2D Tapered Resonator Polygon that sits FLUSH on y=508 of the Horizontal Pedestal Base
  const soundboardDividerForward = buildInterpolatingSpline(soundboardDividerPts, true);
  const resonator2DBodyPath = `${soundboardDividerForward} L ${outerEndX} ${outerEndY} L ${outerStartX} ${pedestalTopY} L 142 ${pedestalTopY} Z`;

  const soundboardTopEdgeLine = buildInterpolatingSpline(soundboardTopEdgePts);
  const soundboardEyeletLine = buildInterpolatingSpline(soundboardEyeletPts);
  const soundboardDividerLine = buildInterpolatingSpline(soundboardDividerPts);
  const resonatorOuterBackLine = `M ${outerStartX} ${pedestalTopY} L ${outerEndX} ${outerEndY}`;

  // Inner 2D parallel gold trim line inside the tapered resonator box (from x=192, y=508 on the pedestal to the right knee)
  const resonatorInnerTrimLine = `M 192 ${pedestalTopY} L 884 ${kneeMeetEyeletY + 19}`;

  // Continuous Harmonic Chord Line passing directly through the center of all 11 active fret nodes (I -> XI)
  const activeNodesContourPath = buildInterpolatingSpline(
    geometry.map((g) => ({ x: g.x, y: g.activeNodeY }))
  );

  // Subtle continuous harmonic tier guide curves for Level 1, Level 2, and Level 3 across all 11 strings
  const level1ContourPath = buildInterpolatingSpline(
    geometry.map((g) => ({ x: g.x, y: g.nodes[0]?.y ?? g.bottomY }))
  );
  const level2ContourPath = buildInterpolatingSpline(
    geometry.map((g) => ({ x: g.x, y: g.nodes[1]?.y ?? g.activeNodeY }))
  );
  const level3ContourPath = buildInterpolatingSpline(
    geometry.map((g) => ({ x: g.x, y: g.nodes[2]?.y ?? g.topY }))
  );

  // Seven Stars of Ursa Major (Orsa Maggiore)
  const ursaMajorStars = [
    { x: -36, y: -16, r: 2.6 },
    { x: -32, y: 4, r: 2.3 },
    { x: -11, y: 8, r: 2.3 },
    { x: -7, y: -9, r: 2.2 },
    { x: 10, y: -5, r: 2.3 },
    { x: 25, y: 2, r: 2.5 },
    { x: 40, y: 15, r: 2.7 },
  ];

  return (
    <div className="relative w-full h-full flex flex-col justify-between select-none overflow-hidden rounded-sm border border-[#C8A662]/45 bg-[#0A0907]">
      {/* Restored Fiume Art Deco Bas-Relief Background Image & Atmospheric Vignette */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.18] bg-cover bg-center mix-blend-screen"
        style={{
          backgroundImage: `url('/img/harp/relief.jpg')`,
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 46% 42%, rgba(200, 166, 98, 0.12) 0%, rgba(12, 10, 8, 0.86) 65%, rgba(8, 7, 5, 0.97) 100%)',
        }}
      />

      {/* Top Art Deco Instrumentation Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-5 pt-3 pb-2 border-b border-[#C8A662]/35 bg-[#0E0C09]/90 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className="w-2.5 h-2.5 rotate-45 border border-[#F2D06B] bg-[#C8A662]" />
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-display text-xs md:text-sm tracking-[0.22em] uppercase text-[#F5E6C8] font-semibold">
                {t('leg.lira')}
              </span>
              <span className="text-xs text-[#C8A662] font-serif">
                {t('leg.lira.sub')}
              </span>
            </div>
            <p className="text-[11px] text-[#A3967E] tracking-wide">
              {t('leg.lira.hint')}
            </p>
          </div>
        </div>

        {/* Category Legend & Harmonic State */}
        <div className="flex flex-wrap items-center gap-4 text-[11px]">
          {(Object.keys(CATEGORY_COLORS) as LawCategory[]).map((cat) => (
            <div key={cat} className="hidden xl:flex items-center gap-1.5">
              <span
                className="inline-block w-2 h-2 rotate-45"
                style={{ backgroundColor: CATEGORY_COLORS[cat].stroke }}
              />
              <span className="uppercase tracking-[0.14em] text-[#D8C7A8]">
                {t(CATEGORY_COLORS[cat].labelKey)}
              </span>
            </div>
          ))}
          <div className="pl-3 border-l border-[#C8A662]/35 flex items-center gap-2 font-mono-tabular">
            <span className="text-[#9E9078] uppercase tracking-wider">{t('leg.lira.status')}</span>
            <span
              className={`font-semibold tracking-wider ${
                metrics.chordState === 'FRACTURE_RISK'
                  ? 'text-[#E0533C]'
                  : metrics.chordState === 'GOLDEN_RESONANCE'
                  ? 'text-[#F2D06B]'
                  : 'text-[#E5B869]'
              }`}
            >
              {t(metrics.chordTitleKey)} ({metrics.charterMet} / {metrics.charterTotal})
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            className="border border-[#C8A662]/45 px-2 py-1 text-[11px] tracking-wider text-[#D8C7A8] hover:bg-[#D4AF37]/10 focus:outline-none focus:ring-1"
            title={t(muted ? 'leg.lira.unmute' : 'leg.lira.mute')}
            aria-pressed={muted}
          >
            {t(muted ? 'leg.lira.muted' : 'leg.lira.audible')}
          </button>
        </div>
      </div>

      {/* Main Interactive SVG Harp Stage */}
      <div className="relative z-10 flex-1 w-full min-h-0 flex items-center justify-center px-2 py-1">
        <div className="relative w-full h-full max-w-[1140px] max-h-[650px] aspect-[1000/620]">
          <svg
            viewBox="0 0 1000 620"
            className="w-full h-full overflow-visible"
            role="img"
            aria-label={t('leg.lira.aria')}
          >
            <defs>
              <clipPath id="carnaro-seal-clip">
                <circle cx="764" cy="426" r="74" />
              </clipPath>
            </defs>

            {/* ===================================================================== */}
            {/* 1. OUTER ARCHITECTURAL DOUBLE-LINE FRAME & CORNER ORNAMENTS           */}
            {/* ===================================================================== */}
            <g stroke="#A68E5B" fill="none">
              <rect
                x="16"
                y="10"
                width="968"
                height="600"
                strokeWidth={1.2 * strokeScale}
              />
              <rect
                x="23"
                y="17"
                width="954"
                height="586"
                strokeWidth={0.7 * strokeScale}
              />
              <path d="M 16 44 L 44 10 M 16 58 L 58 10 M 16 30 L 30 10" strokeWidth="0.9" />
              <path d="M 984 44 L 956 10 M 984 58 L 942 10 M 984 30 L 970 10" strokeWidth="0.9" />
              <path d="M 16 576 L 44 610 M 16 562 L 58 610 M 16 590 L 30 610" strokeWidth="0.9" />
              <path d="M 984 576 L 956 610 M 984 562 L 942 610 M 984 590 L 970 610" strokeWidth="0.9" />
            </g>

            {/* ===================================================================== */}
            {/* 2. LOWER-RIGHT CHAMBER: CARNARO OUROBOROS & URSA MAJOR SEAL           */}
            {/* ===================================================================== */}
            {silhouette !== 'IMPERIAL_LYRE' && (
              <g>
                <g clipPath="url(#carnaro-seal-clip)" opacity="0.26">
                  <image
                    href="/img/harp/seal.jpg"
                    x="684"
                    y="346"
                    width="160"
                    height="160"
                    preserveAspectRatio="xMidYMid slice"
                  />
                </g>

                <g transform="translate(764, 426)">
                  <circle
                    cx="0"
                    cy="0"
                    r="80"
                    fill="none"
                    stroke="#8A7240"
                    strokeWidth="0.8"
                  />
                  <circle
                    cx="0"
                    cy="0"
                    r="74"
                    fill="rgba(14, 12, 9, 0.72)"
                    stroke="#C8A662"
                    strokeWidth={1.6 * strokeScale}
                  />
                  <circle
                    cx="0"
                    cy="0"
                    r="66"
                    fill="none"
                    stroke="#A68E5B"
                    strokeWidth="0.9"
                  />
                  <polygon
                    points="0,-78 10,-71 0,-64 -10,-71"
                    fill="#18130C"
                    stroke="#F2D06B"
                    strokeWidth="1.2"
                  />

                  {/* Continuous Constellation Lines of Ursa Major (Orsa Maggiore) */}
                  <polyline
                    points={ursaMajorStars.map((s) => `${s.x},${s.y}`).join(' ')}
                    fill="none"
                    stroke="#F2D06B"
                    strokeWidth="1.15"
                  />
                  <line
                    x1={ursaMajorStars[0].x}
                    y1={ursaMajorStars[0].y}
                    x2={ursaMajorStars[3].x}
                    y2={ursaMajorStars[3].y}
                    stroke="#F2D06B"
                    strokeWidth="0.95"
                  />
                  {ursaMajorStars.map((star, sIdx) => (
                    <g key={sIdx} transform={`translate(${star.x}, ${star.y})`}>
                      <polygon
                        points="0,-4.5 1.3,-1.3 4.5,0 1.3,1.3 0,4.5 -1.3,1.3 -4.5,0 -1.3,-1.3"
                        fill="#FFF3C4"
                      />
                      <circle cx="0" cy="0" r={star.r} fill="#F2D06B" />
                    </g>
                  ))}

                  <text
                    x="0"
                    y="-36"
                    textAnchor="middle"
                    fill="#E6D7B8"
                    fontSize="7.5"
                    letterSpacing="1.1"
                    className="font-display uppercase"
                  >
                    {t('leg.lira.regency')}
                  </text>
                  <text
                    x="0"
                    y="33"
                    textAnchor="middle"
                    fill="#F2D06B"
                    fontSize="8"
                    letterSpacing="2.2"
                    className="font-display uppercase font-semibold"
                  >
                    {t('leg.lira.motto')}
                  </text>
                  <text
                    x="0"
                    y="47"
                    textAnchor="middle"
                    fill="#B8A686"
                    fontSize="8"
                    letterSpacing="0.6"
                  >
                    {t('leg.lira.seal')}
                  </text>
                </g>
              </g>
            )}

            {/* ===================================================================== */}
            {/* 3. UNIFIED 2D ORTHOGRAPHIC ELEVATION HARP BODY                        */}
            {/*    Pure 2D Front/Side Elevation: Symmetrical Column + S-Curve Neck    */}
            {/*    + Tapered Diagonal Soundbox Resting Flush on Horizontal Pedestal   */}
            {/* ===================================================================== */}
            {silhouette !== 'IMPERIAL_LYRE' ? (
              <g>
                {/* ----------------------------------------------------------------- */}
                {/* 3A. 2D TAPERED DIAGONAL SOUNDBOX (Cassa Armonica)                 */}
                {/*     Extends all the way down to rest FLUSH along y=508 on the     */}
                {/*     horizontal Pedestal Base right next to the Left Column!       */}
                {/* ----------------------------------------------------------------- */}
                {/* Lower Tapered Resonator Body resting flat on y=508 (x=142..234) */}
                <path
                  d={resonator2DBodyPath}
                  fill="#15110B"
                  stroke="#C8A662"
                  strokeWidth={1.7 * strokeScale}
                />
                {/* Inner 2D Parallel Gold Inlay Line along the Tapered Resonator */}
                <path
                  d={resonatorInnerTrimLine}
                  fill="none"
                  stroke="#7D683D"
                  strokeWidth="0.95"
                />
                {/* Upper 2D Soundboard Moulding Band (Tavola Armonica) where strings anchor */}
                <path
                  d={soundboardBand}
                  fill="#211A10"
                  stroke="#D4AF37"
                  strokeWidth={1.8 * strokeScale}
                />

                {/* Clean 2D Orthographic Acoustic Fret Panels & Diamond Rosettes along the Soundbox */}
                {geometry.map((g, idx) => {
                  const t = idx / (geometry.length - 1);
                  const divY = g.bottomY + 11;
                  const outerX = g.x + Math.round(14 * (1 - t * 0.4));
                  const outerY = getOuterBackY(outerX);
                  const midX = Math.round((g.x + outerX) * 0.5);
                  const midY = Math.round((divY + outerY) * 0.5);

                  return (
                    <g key={`panel-${g.lawId}`} opacity="0.72">
                      {/* 2D Orthographic Rib Divider perpendicular to the diagonal soundbox */}
                      <line
                        x1={g.x}
                        y1={divY}
                        x2={outerX}
                        y2={outerY}
                        stroke="#6E5B3B"
                        strokeWidth="0.85"
                      />
                      {/* Clean 2D Geometric Lozenge Rosettes inside alternating Soundbox Panels */}
                      {idx % 2 === 1 && idx <= 9 && outerY - divY >= 20 && (
                        <g
                          transform={`translate(${midX}, ${midY}) rotate(-21)`}
                        >
                          <polygon
                            points="0,-5.5 8.5,0 0,5.5 -8.5,0"
                            fill="#0D0A07"
                            stroke="#D4AF37"
                            strokeWidth="1.05"
                          />
                          <circle cx="0" cy="0" r="1.9" fill="#F2D06B" />
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Crisp 2D Gold Trim Lines along the Diagonal Soundboard & Resonator */}
                <path
                  d={soundboardTopEdgeLine}
                  fill="none"
                  stroke="#F2D06B"
                  strokeWidth={1.4 * strokeScale}
                />
                <path
                  d={soundboardEyeletLine}
                  fill="none"
                  stroke="#9E8450"
                  strokeWidth={0.95 * strokeScale}
                />
                <path
                  d={soundboardDividerLine}
                  fill="none"
                  stroke="#D4AF37"
                  strokeWidth={1.5 * strokeScale}
                />
                <path
                  d={resonatorOuterBackLine}
                  fill="none"
                  stroke="#C8A662"
                  strokeWidth={1.6 * strokeScale}
                />

                {/* ----------------------------------------------------------------- */}
                {/* 3B. 2D ORTHOGRAPHIC S-CURVE SWAN NECK (Collo d'Arpa)              */}
                {/*     Uniform, graceful double-contoured 2D harmonic arch           */}
                {/* ----------------------------------------------------------------- */}
                <path
                  d={neckBodyBand}
                  fill="#18130C"
                  stroke="#D4AF37"
                  strokeWidth={2.0 * strokeScale}
                />
                <path
                  d={neckTopEdgeLine}
                  fill="none"
                  stroke="#F2D06B"
                  strokeWidth={1.6 * strokeScale}
                />
                <path
                  d={neckUpperInlayLine}
                  fill="none"
                  stroke="#9E8450"
                  strokeWidth={0.9 * strokeScale}
                />
                <path
                  d={neckPinCenterLine}
                  fill="none"
                  stroke="#6E5B3B"
                  strokeWidth={0.8 * strokeScale}
                />
                <path
                  d={neckLowerInlayLine}
                  fill="none"
                  stroke="#9E8450"
                  strokeWidth={0.9 * strokeScale}
                />
                <path
                  d={neckBottomEdgeLine}
                  fill="none"
                  stroke="#F2D06B"
                  strokeWidth={1.5 * strokeScale}
                />

                {/* ----------------------------------------------------------------- */}
                {/* 3C. 2D ORTHOGRAPHIC RIGHT SHOULDER VOLUTE & KNEE ARCH (x=876)     */}
                {/* ----------------------------------------------------------------- */}
                <g transform={`translate(876, ${lastG.topY})`}>
                  {/* 2D Curved Knee Bracket smoothly connecting the Right Neck Scroll to the Soundboard Tip */}
                  <path
                    d={`M -6 10 C 20 18, 22 ${
                      kneeMeetEyeletY - lastG.topY - 8
                    }, 14 ${kneeMeetEyeletY - lastG.topY + 26} L -2 ${
                      kneeMeetEyeletY - lastG.topY + 10
                    } C 6 ${
                      kneeMeetEyeletY - lastG.topY - 14
                    }, 4 20, -12 13 Z`}
                    fill="#1C160E"
                    stroke="#D4AF37"
                    strokeWidth={1.7 * strokeScale}
                  />
                  {/* Strictly Horizontal 2D Collar Rings on the Right Knee Arch */}
                  <rect
                    x="-2"
                    y={(kneeMeetEyeletY - lastG.topY) * 0.44}
                    width="16"
                    height="5"
                    fill="#241C11"
                    stroke="#F2D06B"
                    strokeWidth="1.1"
                  />
                  <rect
                    x="-1"
                    y={(kneeMeetEyeletY - lastG.topY) * 0.72}
                    width="16"
                    height="5"
                    fill="#241C11"
                    stroke="#F2D06B"
                    strokeWidth="1.1"
                  />

                  {/* Classical 2D Spiral Volute Scroll at Right Tip of S-Curve Neck */}
                  <circle
                    cx="8"
                    cy="0"
                    r="19"
                    fill="#16120B"
                    stroke="#F2D06B"
                    strokeWidth={1.9 * strokeScale}
                  />
                  <circle
                    cx="8"
                    cy="0"
                    r="13"
                    fill="#211A10"
                    stroke="#C8A662"
                    strokeWidth="1.1"
                  />
                  <path
                    d="M 8 -8 A 8 8 0 1 1 0 0 A 5 5 0 1 1 8 4"
                    fill="none"
                    stroke="#F2D06B"
                    strokeWidth="1.3"
                  />
                  <circle cx="8" cy="0" r="3" fill="#F2D06B" />

                  {/* Lower Soundboard Knee Rosette Medallion */}
                  <circle
                    cx="4"
                    cy={kneeMeetEyeletY - lastG.topY + 12}
                    r="11"
                    fill="#16120B"
                    stroke="#F2D06B"
                    strokeWidth="1.5"
                  />
                  <polygon
                    points={`4,${kneeMeetEyeletY - lastG.topY + 6} 10,${
                      kneeMeetEyeletY - lastG.topY + 12
                    } 4,${kneeMeetEyeletY - lastG.topY + 18} -2,${
                      kneeMeetEyeletY - lastG.topY + 12
                    }`}
                    fill="#D4AF37"
                  />
                </g>

                {/* ----------------------------------------------------------------- */}
                {/* 3D. PURE 2D ORTHOGRAPHIC LEFT COLUMN, CENTER HANDLE & PEDESTAL    */}
                {/*     100% Bilaterally Symmetrical around x=124 (Zero 3D Skew!)     */}
                {/* ----------------------------------------------------------------- */}
                <g>
                  {/* (1) 2D NECK-TO-CAPITAL BRASS JOINT COLLAR (x=140..150, y=50..86) */}
                  <rect
                    x="140"
                    y={firstG.topY - 18}
                    width="9"
                    height="36"
                    fill="#241C11"
                    stroke="#F2D06B"
                    strokeWidth="1.35"
                  />
                  <line
                    x1="145"
                    y1={firstG.topY - 16}
                    x2="145"
                    y2={firstG.topY + 16}
                    stroke="#C8A662"
                    strokeWidth="0.9"
                  />

                  {/* (2) SYMMETRICAL 2D FLUTED COLUMN SHAFT (Centered at x=124, width=36px: x=106..142) */}
                  <rect
                    x="106"
                    y="92"
                    width="36"
                    height="372"
                    fill="#16120B"
                    stroke="#F2D06B"
                    strokeWidth={1.9 * strokeScale}
                  />
                  {/* Inner Symmetrical Vertical Gold Framing Lines */}
                  <line
                    x1="110"
                    y1="94"
                    x2="110"
                    y2="462"
                    stroke="#A68E5B"
                    strokeWidth="0.9"
                  />
                  <line
                    x1="138"
                    y1="94"
                    x2="138"
                    y2="462"
                    stroke="#A68E5B"
                    strokeWidth="0.9"
                  />
                  {/* 5 Symmetrical Vertical Fluting Channels (Pure 2D Cylindrical Shading via Line Spacing) */}
                  {[114, 119, 124, 129, 134].map((fx) => (
                    <line
                      key={fx}
                      x1={fx}
                      y1="94"
                      x2={fx}
                      y2="462"
                      stroke={fx === 124 ? '#D4AF37' : '#6E5B3B'}
                      strokeWidth={fx === 124 ? '1.15' : '0.8'}
                    />
                  ))}

                  {/* (3) SYMMETRICAL 2D CENTER HANDLE / GRIP SLEEVE (Impugnatura Centrale, y=218..346) */}
                  <g>
                    {/* Left Ergonomic 2D Finger-Guard Bow (Pure 2D Profile Curve) */}
                    <path
                      d="M 103 230 C 89 248, 89 316, 103 334 L 103 326 C 95 310, 95 254, 103 238 Z"
                      fill="#221A10"
                      stroke="#D4AF37"
                      strokeWidth="1.3"
                    />
                    {/* Main Symmetrical 2D Handle Sleeve (x=102..146, centered at x=124) */}
                    <rect
                      x="102"
                      y="226"
                      width="44"
                      height="112"
                      fill="#1D160E"
                      stroke="#F2D06B"
                      strokeWidth="1.6"
                    />
                    {/* Inner Symmetrical Vertical Trim on Handle */}
                    <line
                      x1="107"
                      y1="228"
                      x2="107"
                      y2="336"
                      stroke="#9E8450"
                      strokeWidth="0.9"
                    />
                    <line
                      x1="141"
                      y1="228"
                      x2="141"
                      y2="336"
                      stroke="#9E8450"
                      strokeWidth="0.9"
                    />
                    {/* Strictly Horizontal Reeded Grip Grooves on Handle */}
                    {[240, 250, 260, 304, 314, 324].map((hy) => (
                      <line
                        key={hy}
                        x1="107"
                        y1={hy}
                        x2="141"
                        y2={hy}
                        stroke="#8A7240"
                        strokeWidth="0.95"
                      />
                    ))}
                    {/* Strictly Horizontal Upper & Lower Stepped Handle Bolsters (x=98..150) */}
                    <rect
                      x="98"
                      y="218"
                      width="52"
                      height="8"
                      fill="#261E12"
                      stroke="#F2D06B"
                      strokeWidth="1.35"
                    />
                    <rect
                      x="98"
                      y="338"
                      width="52"
                      height="8"
                      fill="#261E12"
                      stroke="#F2D06B"
                      strokeWidth="1.35"
                    />
                    {/* Center 2D Carnaro Diamond Medallion on Handle (x=124, y=282) */}
                    <polygon
                      points="124,265 138,282 124,299 110,282"
                      fill="#120E09"
                      stroke="#F2D06B"
                      strokeWidth="1.45"
                    />
                    <polygon
                      points="124,272 132,282 124,292 116,282"
                      fill="#D4AF37"
                    />
                    <circle cx="124" cy="282" r="2.4" fill="#FFF3C4" />
                  </g>

                  {/* (4) STRICTLY HORIZONTAL 2D TORUS RING COLLARS (Upper y=152 & Lower y=406) */}
                  {[152, 406].map((ry) => (
                    <g key={ry}>
                      <rect
                        x="100"
                        y={ry - 4}
                        width="48"
                        height="8"
                        rx="2"
                        fill="#241C11"
                        stroke="#F2D06B"
                        strokeWidth="1.35"
                      />
                      <polygon
                        points={`124,${ry - 3.5} 129,${ry} 124,${ry + 3.5} 119,${ry}`}
                        fill="#F2D06B"
                      />
                    </g>
                  ))}

                  {/* (5) SYMMETRICAL 2D CLASSICAL BELL CAPITAL & STEPPED ABACUS (y=20..94, centered at x=124) */}
                  <g>
                    {/* Horizontal Double-Torus Necking Ring at Base of Capital (y=86..94) */}
                    <rect
                      x="100"
                      y="86"
                      width="48"
                      height="7"
                      rx="2"
                      fill="#241C11"
                      stroke="#F2D06B"
                      strokeWidth="1.35"
                    />
                    {/* Symmetrical Flared 2D Bell Capital (Campana, y=54..86, widening from x=104..144 to x=96..152) */}
                    <path
                      d="M 96 54 L 152 54 C 148 66, 146 76, 144 86 L 104 86 C 102 76, 100 66, 96 54 Z"
                      fill="#1C160E"
                      stroke="#F2D06B"
                      strokeWidth="1.65"
                    />
                    {/* Symmetrical Carved Leaf Channels inside the 2D Bell Capital */}
                    <line x1="108" y1="56" x2="112" y2="84" stroke="#9E8450" strokeWidth="0.9" />
                    <line x1="116" y1="56" x2="118" y2="84" stroke="#C8A662" strokeWidth="0.95" />
                    <line x1="124" y1="56" x2="124" y2="84" stroke="#F2D06B" strokeWidth="1.15" />
                    <line x1="132" y1="56" x2="130" y2="84" stroke="#C8A662" strokeWidth="0.95" />
                    <line x1="140" y1="56" x2="136" y2="84" stroke="#9E8450" strokeWidth="0.9" />

                    {/* Strictly Horizontal Stepped Art Deco Abacus Slabs (y=40..54) */}
                    <rect
                      x="92"
                      y="47"
                      width="64"
                      height="7"
                      fill="#261E12"
                      stroke="#F2D06B"
                      strokeWidth="1.4"
                    />
                    <rect
                      x="88"
                      y="40"
                      width="72"
                      height="7"
                      fill="#18130C"
                      stroke="#F2D06B"
                      strokeWidth="1.5"
                    />
                    {/* Symmetrical 2D Corner Volute Rosettes on Capital (x=94 and x=154) */}
                    <circle
                      cx="94"
                      cy="51"
                      r="5"
                      fill="#14100A"
                      stroke="#F2D06B"
                      strokeWidth="1.3"
                    />
                    <circle
                      cx="154"
                      cy="51"
                      r="5"
                      fill="#14100A"
                      stroke="#F2D06B"
                      strokeWidth="1.3"
                    />
                    {/* Symmetrical 2D Fiume Crown Finial at Top Center (x=124, y=20..40) */}
                    <polygon
                      points="124,18 131,31 146,27 136,40 112,40 102,27 117,31"
                      fill="#221A10"
                      stroke="#F2D06B"
                      strokeWidth="1.4"
                    />
                    <polygon
                      points="124,24 129,33 124,39 119,33"
                      fill="#D4AF37"
                    />
                  </g>

                  {/* (6) SYMMETRICAL 2D FLARED COLUMN BASE BELL (Campana di Base, y=462..508) */}
                  {/*     Clasps the column foot and locks cleanly into the Soundboard junction on y=508! */}
                  <g>
                    {/* Upper Torus Collar of Base Bell (y=460..467) */}
                    <rect
                      x="100"
                      y="460"
                      width="48"
                      height="7"
                      rx="2"
                      fill="#241C11"
                      stroke="#F2D06B"
                      strokeWidth="1.35"
                    />
                    {/* Symmetrical Flared 2D Base Bell (widening from x=104..144 at y=467 to x=96..152 at y=501) */}
                    <path
                      d="M 104 467 L 144 467 C 146 480, 148 490, 152 501 L 96 501 C 100 490, 102 480, 104 467 Z"
                      fill="#1C160E"
                      stroke="#F2D06B"
                      strokeWidth="1.65"
                    />
                    {/* Symmetrical Fluted Ribs on Base Bell */}
                    <line x1="112" y1="469" x2="106" y2="499" stroke="#9E8450" strokeWidth="0.9" />
                    <line x1="118" y1="469" x2="115" y2="499" stroke="#C8A662" strokeWidth="0.95" />
                    <line x1="124" y1="469" x2="124" y2="499" stroke="#F2D06B" strokeWidth="1.15" />
                    <line x1="130" y1="469" x2="133" y2="499" stroke="#C8A662" strokeWidth="0.95" />
                    <line x1="136" y1="469" x2="142" y2="499" stroke="#9E8450" strokeWidth="0.9" />
                    {/* Horizontal Base Torus Moulding sitting flush on y=508 (x=92..156) */}
                    <rect
                      x="92"
                      y="501"
                      width="64"
                      height="7"
                      rx="2"
                      fill="#261E12"
                      stroke="#F2D06B"
                      strokeWidth="1.45"
                    />
                  </g>

                  {/* (7) UNIFIED 2D HORIZONTAL STEPPED PEDESTAL BASE & PEDAL BOX (Pedaliera, y=508..546) */}
                  {/*     Supports BOTH the Left Column (x=92..156) AND the Diagonal Soundbox (x=142..234) */}
                  {/*     flush along the horizontal plane y=508! Zero skewed 3D polygons!                 */}
                  <g>
                    {/* Upper Horizontal Pedestal Cornice Slab (y=508..515, x=86..246) */}
                    <rect
                      x="86"
                      y="508"
                      width="160"
                      height="7"
                      fill="#241C11"
                      stroke="#F2D06B"
                      strokeWidth="1.5"
                    />
                    {/* Main Horizontal 2D Pedal Box Plinth (y=515..538, x=90..242) */}
                    <rect
                      x="90"
                      y="515"
                      width="152"
                      height="23"
                      fill="#16120B"
                      stroke="#D4AF37"
                      strokeWidth="1.65"
                    />
                    {/* Inset 2D Art Deco Frame inside the Pedal Box */}
                    <rect
                      x="95"
                      y="519"
                      width="142"
                      height="15"
                      fill="none"
                      stroke="#8A7240"
                      strokeWidth="0.9"
                    />
                    {/* Broad Grounded Horizontal Stepped Base Plinth (y=538..546, x=80..252) */}
                    <rect
                      x="80"
                      y="538"
                      width="172"
                      height="8"
                      fill="#241C11"
                      stroke="#F2D06B"
                      strokeWidth="1.5"
                    />
                    {/* 7 Symmetrical Horizontal 2D Brass Concert Harp Pedals along the Pedal Box */}
                    {[102, 120, 138, 158, 178, 196, 214].map((pedX) => (
                      <g key={pedX}>
                        {/* Pedal Slot Recess */}
                        <rect
                          x={pedX - 4}
                          y="521"
                          width="8"
                          height="13"
                          fill="#0B0906"
                          stroke="#6E5B3B"
                          strokeWidth="0.75"
                        />
                        {/* Brass Pedal Cap in 2D Orthographic Elevation */}
                        <rect
                          x={pedX - 2.5}
                          y="525"
                          width="5"
                          height="11"
                          rx="1"
                          fill="#F2D06B"
                          stroke="#120E09"
                          strokeWidth="0.85"
                        />
                      </g>
                    ))}
                  </g>
                </g>
              </g>
            ) : (
              /* ---- SILHOUETTE B: IMPERIAL ORPHIC U-LYRE ---- */
              <g>
                <path
                  d="M 155 495 C 92 380, 95 190, 148 84 C 168 50, 200 62, 190 96 C 145 200, 145 365, 195 485 Z"
                  fill="#18130C"
                  stroke="#D4AF37"
                  strokeWidth={2.0 * strokeScale}
                />
                <path
                  d="M 865 495 C 928 380, 925 190, 872 84 C 852 50, 820 62, 830 96 C 875 200, 875 365, 825 485 Z"
                  fill="#18130C"
                  stroke="#D4AF37"
                  strokeWidth={2.0 * strokeScale}
                />
                <path
                  d={neckBodyBand}
                  fill="#18130C"
                  stroke="#C8A662"
                  strokeWidth={2.0 * strokeScale}
                />
                <path
                  d={soundboardBand}
                  fill="#18130C"
                  stroke="#C8A662"
                  strokeWidth={2.0 * strokeScale}
                />
              </g>
            )}

            {/* ===================================================================== */}
            {/* 4. CONTINUOUS ART DECO COLONNADE REGISTER BASE                        */}
            {/* ===================================================================== */}
            <g>
              <rect
                x="72"
                y="556"
                width="856"
                height="48"
                fill="#100D08"
                stroke="#C8A662"
                strokeWidth="1.5"
              />
              <line
                x1="72"
                y1="561"
                x2="928"
                y2="561"
                stroke="#8A7240"
                strokeWidth="0.8"
              />
            </g>

            {/* ===================================================================== */}
            {/* 5. CONTINUOUS FRET-TIER CONTOURS & ACTIVE HARMONIC CHORD LINE         */}
            {/*    Passes directly through the center of every node from I to XI!     */}
            {/* ===================================================================== */}
            <g className="pointer-events-none">
              <path
                d={level1ContourPath}
                fill="none"
                stroke="#6E5B3B"
                strokeWidth="0.75"
                opacity="0.45"
              />
              <path
                d={level2ContourPath}
                fill="none"
                stroke="#6E5B3B"
                strokeWidth="0.75"
                opacity="0.45"
              />
              <path
                d={level3ContourPath}
                fill="none"
                stroke="#6E5B3B"
                strokeWidth="0.75"
                opacity="0.45"
              />

              {/* Primary Unbroken Golden Harmonic Line connecting all 11 Active Law Levels (I -> II -> ... -> XI) */}
              <path
                d={activeNodesContourPath}
                fill="none"
                stroke="#F2D06B"
                strokeWidth={1.8 * strokeScale}
                opacity="0.9"
              />
            </g>

            {/* ===================================================================== */}
            {/* 6. THE 11 HARP STRINGS (ORIGINAL TAUGHT GOLDEN STRING STYLE)          */}
            {/*    100% Continuous Vertical Strings from Top Pin to Soundboard Eyelet */}
            {/* ===================================================================== */}
            {geometry.map((g, idx) => {
              const law = laws[idx];
              const catStyle = CATEGORY_COLORS[law.category];
              const isSelected = law.id === selectedLawId;
              const isHovered = law.id === hoveredStringId;
              const isPlucked = law.id === lastPluckedStringId;
              const activeLevel = activeLevels[law.id] ?? law.defaultLevel;

              const bassToTrebleGauge = 1.32 - (idx / 10) * 0.48;
              const baseStrokeWidth =
                (isSelected ? 2.9 : isHovered ? 2.3 : 1.7) *
                strokeScale *
                bassToTrebleGauge;

              return (
                <g key={law.id}>
                  {/* 6A. REGISTER SLOT DIVIDER INSIDE THE BOTTOM COLONNADE BAR */}
                  {idx < geometry.length - 1 && (
                    <line
                      x1={g.x + 33}
                      y1="561"
                      x2={g.x + 33}
                      y2="604"
                      stroke="#5C4C30"
                      strokeWidth="0.75"
                      opacity="0.65"
                    />
                  )}

                  {/* 6B. TOP TUNING KEY & BRIDGE PIN ON THE S-CURVE NECK */}
                  <g transform={`translate(${g.x}, ${g.topY})`}>
                    <line
                      x1="0"
                      y1="-25"
                      x2="0"
                      y2="0"
                      stroke="#C8A662"
                      strokeWidth={1.9 * strokeScale}
                    />
                    <polygon
                      points="0,-33 8,-26.5 0,-20 -8,-26.5"
                      fill={isSelected ? '#FFF3C4' : '#D4AF37'}
                      stroke="#0A0907"
                      strokeWidth="0.9"
                    />
                    <circle
                      cx="0"
                      cy="0"
                      r={isSelected ? 6.8 : 5}
                      fill="#120E09"
                      stroke={isSelected ? '#FFF3C4' : catStyle.stroke}
                      strokeWidth={isSelected ? 2.0 : 1.4}
                    />
                    <circle
                      cx="0"
                      cy="0"
                      r="2.2"
                      fill={isSelected ? '#FFF3C4' : '#D4AF37'}
                    />
                  </g>

                  {/* 6C. BOTTOM BRASS SOUNDBOARD EYELET */}
                  <g transform={`translate(${g.x}, ${g.bottomY})`}>
                    <polygon
                      points="0,-7.5 6.5,0 0,7.5 -6.5,0"
                      fill="#120E09"
                      stroke={isSelected ? '#FFF3C4' : '#C8A662'}
                      strokeWidth="1.5"
                    />
                    <circle
                      cx="0"
                      cy="0"
                      r="2.4"
                      fill={isSelected ? '#FFF3C4' : catStyle.stroke}
                    />
                  </g>

                  {/* 6D. SYMPATHETIC PARALLEL OVERTONE WIRE */}
                  <line
                    x1={g.x - 3.5}
                    y1={g.topY + 8}
                    x2={g.x - 3.5}
                    y2={g.bottomY - 8}
                    stroke={catStyle.stroke}
                    strokeWidth="0.6"
                    opacity={isSelected || isHovered ? 0.65 : 0.3}
                  />

                  {/* 6E. FULL CONTINUOUS HARP STRING (Unbroken from topY through all 3-4 fret nodes to bottomY) */}
                  <line
                    x1={g.x}
                    y1={g.topY}
                    x2={g.x}
                    y2={g.bottomY}
                    stroke={isSelected ? '#F5E6C8' : catStyle.stroke}
                    strokeWidth={baseStrokeWidth}
                    opacity={isSelected || isHovered ? 0.95 : 0.78}
                  />

                  {/* 6F. ACTIVE RESONATING STRING SEGMENT (Brighter Gold Core from Active Node to Soundboard) */}
                  <line
                    x1={g.x}
                    y1={g.activeNodeY}
                    x2={g.x}
                    y2={g.bottomY}
                    stroke={isSelected ? '#FFF8DC' : '#FFF0B8'}
                    strokeWidth={baseStrokeWidth * 1.25}
                  />

                  {/* Plucked Vibrating Standing Wave */}
                  {isPlucked && (
                    <path
                      d={`M ${g.x} ${g.topY} Q ${g.x + 10} ${
                        (g.topY + g.bottomY) / 2
                      } ${g.x} ${g.bottomY}`}
                      fill="none"
                      stroke="#FFF8DC"
                      strokeWidth="2.0"
                    />
                  )}

                  {/* 6G. LEVEL NODES (3 OR 4 NODES PER STRING) */}
                  {g.nodes.map((node) => {
                    const isNodeHovered =
                      hoveredNode?.lawId === law.id &&
                      hoveredNode?.level === node.level;

                    return (
                      <g
                        key={node.level}
                        transform={`translate(${node.x}, ${node.y})`}
                      >
                        {node.isActive && (
                          <>
                            <circle
                              cx="0"
                              cy="0"
                              r={isSelected ? 13 : 10.5}
                              fill="none"
                              stroke={isSelected ? '#FFF3C4' : catStyle.stroke}
                              strokeWidth="1.15"
                            />
                            <polygon
                              points="0,-12.5 12.5,0 0,12.5 -12.5,0"
                              fill="none"
                              stroke={catStyle.stroke}
                              strokeWidth="1.15"
                            />
                          </>
                        )}

                        <polygon
                          points={
                            node.isActive
                              ? '0,-8.5 8.5,0 0,8.5 -8.5,0'
                              : isNodeHovered
                              ? '0,-7.5 7.5,0 0,7.5 -7.5,0'
                              : '0,-5.5 5.5,0 0,5.5 -5.5,0'
                          }
                          fill={
                            node.isActive
                              ? '#FFF2B2'
                              : node.isUnlocked
                              ? catStyle.nodeFill
                              : '#14110C'
                          }
                          stroke={
                            node.isActive
                              ? '#0A0907'
                              : isNodeHovered
                              ? '#FFF2B2'
                              : catStyle.stroke
                          }
                          strokeWidth={node.isActive ? 1.6 : 1.25}
                        />

                        {(node.isActive || isNodeHovered || isSelected) && (
                          <text
                            x="0"
                            y="3"
                            textAnchor="middle"
                            fill={node.isActive ? '#090806' : '#F5E6C8'}
                            fontSize={node.isActive ? '8.5' : '7.5'}
                            fontWeight="bold"
                            className="font-mono-tabular pointer-events-none"
                          >
                            {node.level - 1}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* 6H. CLEAN PEDESTAL COLUMN SLOT IN THE BOTTOM REGISTER */}
                  <g transform={`translate(${g.x}, 580)`}>
                    {isSelected && (
                      <rect
                        x="-28"
                        y="-22"
                        width="56"
                        height="44"
                        fill="#1D170F"
                        stroke="#F2D06B"
                        strokeWidth="1.2"
                      />
                    )}
                    <text
                      x="0"
                      y="-6"
                      textAnchor="middle"
                      fill={isSelected ? '#FFF3C4' : '#F2D06B'}
                      fontSize={isSelected ? '11' : '10'}
                      fontWeight="bold"
                      className="font-display tracking-wider"
                    >
                      {law.roman}
                    </text>
                    <text
                      x="0"
                      y="7"
                      textAnchor="middle"
                      fill={isSelected ? '#F5E6C8' : '#C8B696'}
                      fontSize="8.5"
                      letterSpacing="0.5"
                    >
                      {law.shortTitle}
                    </text>
                    <text
                      x="0"
                      y="18"
                      textAnchor="middle"
                      fill={isSelected ? '#FFF0B8' : '#9E8C6C'}
                      fontSize="7.5"
                      className="font-mono-tabular"
                    >
                      {activeLevel - 1}/{law.maxLevels - 1}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>

          {/* ===================================================================== */}
          {/* 7. ACCESSIBLE NATIVE BUTTON OVERLAY FOR ALL 11 STRINGS & 39 NODES     */}
          {/* ===================================================================== */}
          <div className="absolute inset-0 pointer-events-none">
            {geometry.map((g, idx) => {
              const law = laws[idx];
              const isSelected = law.id === selectedLawId;
              const activeLevel = activeLevels[law.id] ?? law.defaultLevel;
              const leftPct = (g.x / 1000) * 100;
              const pedTopPct = (580 / 620) * 100;
              const stringTitle = t('leg.lira.current', {
                n: law.roman, name: law.name, level: activeLevel - 1, max: law.maxLevels - 1,
              });

              return (
                <React.Fragment key={law.id}>
                  <button
                    type="button"
                    onClick={() => onSelectLaw(law.id)}
                    onMouseEnter={() => setHoveredStringId(law.id)}
                    onMouseLeave={() => setHoveredStringId(null)}
                    style={{
                      left: `${leftPct}%`,
                      top: `${pedTopPct}%`,
                    }}
                    className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-12 h-11 rounded-sm transition-all focus:outline-none focus:ring-1 focus:ring-[#F2D06B] ${
                      isSelected
                        ? 'bg-[#D4AF37]/10'
                        : 'hover:bg-[#D4AF37]/10'
                    }`}
                    title={stringTitle}
                    aria-label={stringTitle}
                  >
                    <span className="sr-only">
                      {law.roman} {law.name}
                    </span>
                  </button>

                  {g.nodes.map((node) => {
                    const nodeTopPct = (node.y / 620) * 100;
                    const lvlObj = law.levels.find((l) => l.level === node.level);
                    const nodeTitle = t('leg.lira.node', {
                      n: law.roman, level: node.level - 1, name: law.name, label: lvlObj?.description ?? '',
                    });
                    return (
                      <button
                        key={`${law.id}-lvl-${node.level}`}
                        type="button"
                        onClick={() => onSelectLawLevel(law.id, node.level)}
                        onMouseEnter={() => {
                          setHoveredStringId(law.id);
                          setHoveredNode({ lawId: law.id, level: node.level });
                        }}
                        onMouseLeave={() => {
                          setHoveredStringId(null);
                          setHoveredNode(null);
                        }}
                        style={{
                          left: `${leftPct}%`,
                          top: `${nodeTopPct}%`,
                        }}
                        className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full focus:outline-none focus:ring-1 focus:ring-[#FFF3C4] transition-transform hover:scale-125"
                        title={nodeTitle}
                        aria-label={nodeTitle}
                      />
                    );
                  })}
                </React.Fragment>
              );
            })}
          </div>

          {/* Floating Hover Tooltip at Top-Right of Harp Chamber */}
          {hoveredNode && (() => {
            const hLaw = laws.find((l) => l.id === hoveredNode.lawId);
            const hLvl = hLaw?.levels.find((l) => l.level === hoveredNode.level);
            if (!hLaw || !hLvl) return null;
            return (
              <div className="pointer-events-none absolute top-3 right-3 z-20 max-w-xs px-3.5 py-2.5 bg-[#0E0C09]/95 border border-[#C8A662]">
                <div className="flex items-center justify-between gap-3 text-[10px] uppercase tracking-[0.18em] text-[#F2D06B]">
                  <span>
                    {t('leg.string', { n: hLaw.roman })}
                  </span>
                  <span className="font-mono-tabular">
                    {t('leg.level', { a: hLvl.level - 1, b: hLaw.maxLevels - 1 })}
                  </span>
                </div>
                <div className="mt-0.5 font-display text-xs text-[#F5E6C8] font-semibold">
                  {hLvl.name}
                </div>
                <p className="mt-1 text-[11px] text-[#BEB098] leading-snug">
                  {hLvl.description}
                </p>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Bottom Art Deco Harmonic Status Footer */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-5 py-2 border-t border-[#C8A662]/35 bg-[#0E0C09]/95 text-[11px] text-[#B8A686]">
        <div className="flex items-center gap-4">
          <span>
            <strong className="text-[#F2D06B] uppercase tracking-wider">
              {t('leg.lira.charter')}
            </strong>{' '}
            {t('leg.lira.goals', { met: metrics.charterMet, total: metrics.charterTotal })}
          </span>
        </div>
        <div className="font-mono-tabular text-[#D8C7A8]">
          {t('leg.lira.counts', { laws: laws.length, levels: laws.reduce((n, l) => n + l.maxLevels, 0) })}
        </div>
      </div>
    </div>
  );
};
