/* Data contract for the imported Art Deco harp panel.
   The reference project shipped four fictional law categories; Fiume's statute
   book has three chapters, so the category union is ours. */

export type LawCategory = 'CIVIC' | 'LABOUR' | 'STATE';

export interface LawLevelEffect {
  discipline: number;
  supply: number;
  compliance: number;
  gentry: number;
  tension: number;
}

export interface LawLevel {
  level: 1 | 2 | 3 | 4;
  name: string;
  maxim: string;
  description: string;
  sealCost: number;
  pitchMultiplier: number;
  effects: LawLevelEffect;
}

export interface HarpLaw {
  id: string;
  index: number;
  roman: string;
  name: string;
  shortTitle: string;
  category: LawCategory;
  noteName: string;
  baseFreqHz: number;
  maxLevels: 3 | 4;
  defaultLevel: 1 | 2 | 3 | 4;
  loreSummary: string;
  levels: LawLevel[];
}

export interface HarmonicBridgeRule {
  id: string;
  name: string;
  zhName: string;
  fromLawId: string;
  toLawId: string;
  conditionDescription: string;
  bonusSummary: string;
  checkActive: (activeLevels: Record<string, number>) => boolean;
}

/* The reference panel lists harmonic bridges between pairs of laws. That is a
   mechanic of its own game; here the footer names the charter instead. */
export const HARMONIC_BRIDGES: HarmonicBridgeRule[] = [];
