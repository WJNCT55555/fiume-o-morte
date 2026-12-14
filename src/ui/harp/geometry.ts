import { HarpLaw } from './types';

export type HarpSilhouette = 'CONCERT_ARCH' | 'IMPERIAL_LYRE' | 'DECO_ZIGGURAT';

export interface HarpNodeCoordinate {
  level: 1 | 2 | 3 | 4;
  x: number;
  y: number;
  isActive: boolean;
  isUnlocked: boolean;
}

export interface HarpStringGeometry {
  lawId: string;
  index: number;
  roman: string;
  x: number;
  topY: number;
  bottomY: number;
  length: number;
  activeLevel: 1 | 2 | 3 | 4;
  activeNodeY: number;
  nodes: HarpNodeCoordinate[];
}

export interface MetricModifiers {
  discipline: number;
  supply: number;
  compliance: number;
  gentry: number;
}

export interface CampaignMetrics {
  discipline: number;
  supply: number;
  compliance: number;
  gentry: number;
  tension: number;
  harmonyScore: number;
  totalSealCost: number;
  activeBridges: string[];
  chordState: 'SLACK_CADENCE' | 'GOLDEN_RESONANCE' | 'MARTIAL_DOMINANCE' | 'FRACTURE_RISK';
  chordTitleKey: string;
  marchProjection: string;
  /* Fiume addition: the panel's footer reports the charter's own progress. */
  charterMet: number;
  charterTotal: number;
}

export function getInitialLawLevels(
  laws: HarpLaw[]
): Record<string, 1 | 2 | 3 | 4> {
  const initial: Record<string, 1 | 2 | 3 | 4> = {};
  for (const law of laws) {
    initial[law.id] = law.defaultLevel;
  }
  return initial;
}

/**
 * Computes the SVG coordinates (in a 1000 x 620 viewBox) for all 11 harp strings
 * and their 3 or 4 level nodes according to the chosen Art Deco Harp Silhouette.
 */
export function computeHarpStringGeometry(
  activeLevels: Record<string, 1 | 2 | 3 | 4>,
  silhouette: HarpSilhouette = 'CONCERT_ARCH', laws: HarpLaw[]
): HarpStringGeometry[] {
  const startX = 184;
  const endX = 844;
  const count = laws.length; // 11 strings
  const stepX = (endX - startX) / (count - 1);

  return laws.map((law, i) => {
    const t = i / (count - 1); // 0.0 (left bass String I) to 1.0 (right treble String XI)
    const x = Math.round((startX + i * stepX) * 100) / 100;

    let topY = 98;
    let bottomY = 500;

    if (silhouette === 'CONCERT_ARCH') {
      // Pure 2D Orthographic Side Elevation of a Grand Concert Pedal Harp (L'Arpa del Carnaro):
      // 1) Top S-Curve Swan Neck (Collo d'Arpa):
      //    Emerges horizontally from the Left Column Capital (y=68 at String I),
      //    sweeps down into a graceful harmonic curve around Strings V-VI (y≈106),
      //    and rises into the Right Shoulder Volute Scroll (y=96 at String XI).
      const valleyDip = Math.sin(t * Math.PI) * 38;
      const shoulderArch = -Math.sin(Math.pow(t, 1.35) * Math.PI * 1.15) * 14;
      const rightScrollLift = Math.pow(t, 1.4) * 24;
      topY = Math.round(68 + valleyDip + rightScrollLift + shoulderArch);

      // 2) Straight 2D Orthographic Diagonal Soundboard (Tavola Armonica):
      //    Runs in a true, collinear diagonal line from the bottom-left Column/Pedestal junction
      //    (y=474 at String I, extending back to y=489 at x=142) up to the Right Knee Scroll (y=232 at String XI).
      bottomY = Math.round(474 - t * 242);
    } else if (silhouette === 'IMPERIAL_LYRE') {
      // Classical Orphic U-Lyre with twin gilded horns, curved crossbar yoke, and tortoise-shell soundbox
      const distFromCenter = Math.abs(t - 0.5) * 2; // 1 at outer horns, 0 at center
      topY = Math.round(124 - Math.pow(distFromCenter, 1.8) * 36 + Math.cos(t * Math.PI * 2) * 8);
      bottomY = Math.round(484 + (1 - Math.pow(distFromCenter, 1.5)) * 40);
    } else {
      // DECO_ZIGGURAT: Stepped Futurist-Deco Triangular Harp with terraced soundboard and chevron neck
      const terrace = Math.floor(i / 2) * 38;
      topY = 76 + Math.floor(i / 2) * 12 + (i % 2) * 5;
      bottomY = 516 - terrace - (i % 2) * 14;
    }

    const length = bottomY - topY;
    const padTop = Math.max(24, length * 0.15);
    const padBottom = Math.max(24, length * 0.15);
    const usableSpan = Math.max(72, length - padTop - padBottom);

    const rawActive = activeLevels[law.id] ?? law.defaultLevel;
    const clampedActive = Math.min(Math.max(1, rawActive), law.maxLevels) as 1 | 2 | 3 | 4;

    const visibleLevels = law.levels.slice(0, law.maxLevels);

    // Level 1 is towards the lower soundboard (gentle tension); Level max is near the top golden neck peg (high tension)
    const nodes: HarpNodeCoordinate[] = visibleLevels.map((lvlObj, lvlIdx) => {
      const progress = lvlIdx / (law.maxLevels - 1);
      const nodeY = Math.round((bottomY - padBottom - progress * usableSpan) * 100) / 100;
      return {
        level: lvlObj.level,
        x,
        y: nodeY,
        isActive: lvlObj.level === clampedActive,
        isUnlocked: lvlObj.level <= clampedActive,
      };
    });

    const activeNode = nodes.find((n) => n.isActive) ?? nodes[0];

    return {
      lawId: law.id,
      index: law.index,
      roman: law.roman,
      x,
      topY,
      bottomY,
      length,
      activeLevel: clampedActive,
      activeNodeY: activeNode.y,
      nodes,
    };
  });
}
