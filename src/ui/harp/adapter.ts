/* Adapter: Fiume's read model → the imported harp panel's data contract.
   Our laws have levels 0..max; the panel numbers tiers 1..maxLevels. Level 0 is
   its tier 1 (the law's baseline state), so the shift is uniform. */

import type { CampaignMetrics } from './geometry';
import type { HarpLaw, LawCategory } from './types';

export interface FiumeLawLike {
  id: string;
  zh: string;
  it: string;
  level: number;
  max: number;
  label: string;
  labelIt: string;
  levelList: Array<{ zh: string; it: string; n: number }>;
  effect?: { zh?: string; it?: string } | null;
}

const CHAPTERS: Array<{ category: LawCategory; ids: string[] }> = [
  { category: 'CIVIC', ids: ['elettorale', 'cittadinanza', 'lingua', 'stampa', 'scuola'] },
  { category: 'LABOUR', ids: ['orario', 'lavoro'] },
  { category: 'STATE', ids: ['ordine', 'portofranco', 'dogana', 'fisco'] },
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
// The engraved labels have less than 60 SVG units per string.
const SHORT_IT: Record<string, string> = {
  elettorale: 'Elezioni', cittadinanza: 'Cittadin.', lingua: 'Lingua', scuola: 'Scuola',
  orario: 'Orario', lavoro: 'Tutele', ordine: 'Ordine', portofranco: 'Porto',
  dogana: 'Dogana', fisco: 'Fisco',
};
/* A diatonic run from C3 to F4 — the eleven strings of the Carnaro lyre. */
const NOTES = ['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4', 'D4', 'E4', 'F4'];
const HZ = [130.81, 146.83, 164.81, 174.61, 196.0, 220.0, 246.94, 261.63, 293.66, 329.63, 349.23];

function effectText(law: FiumeLawLike, lang: string): string {
  if (!law.effect) return '';
  return (lang === 'it' ? law.effect.it : law.effect.zh) || law.effect.zh || '';
}

export function buildHarpLaws(laws: FiumeLawLike[], lang: string): HarpLaw[] {
  const byId = new Map(laws.map((law) => [law.id, law]));
  const ordered: Array<{ law: FiumeLawLike; category: LawCategory }> = [];
  for (const chapter of CHAPTERS) {
    for (const id of chapter.ids) {
      const law = byId.get(id);
      if (law) ordered.push({ law, category: chapter.category });
    }
  }
  return ordered.map(({ law, category }, index) => {
    const name = lang === 'it' ? law.it : law.zh;
    const maxLevels = (Math.min(4, law.max + 1) || 1) as 3 | 4;
    const levels = law.levelList.slice(0, maxLevels).map((entry, n) => ({
      level: (n + 1) as 1 | 2 | 3 | 4,
      name,
      maxim: '',
      description: (lang === 'it' ? entry.it : entry.zh) || entry.zh,
      sealCost: 0,
      pitchMultiplier: 1 + n * 0.09,
      effects: { discipline: 0, supply: 0, compliance: 0, gentry: 0, tension: 0 },
    }));
    return {
      id: law.id,
      index: index + 1,
      roman: ROMAN[index] || String(index + 1),
      name,
      shortTitle: lang === 'it' ? SHORT_IT[law.id] || name : name,
      category,
      noteName: NOTES[index] || 'C3',
      baseFreqHz: HZ[index] || 130.81,
      maxLevels,
      defaultLevel: 1 as const,
      loreSummary: effectText(law, lang),
      levels,
    };
  });
}

export function buildActiveLevels(
  harpLaws: HarpLaw[],
  state: { laws?: Record<string, number> }
): Record<string, 1 | 2 | 3 | 4> {
  const out: Record<string, 1 | 2 | 3 | 4> = {};
  for (const law of harpLaws) {
    const raw = (state.laws && state.laws[law.id]) || 0;
    const level = Math.min(Math.max(1, raw + 1), law.maxLevels);
    out[law.id] = level as 1 | 2 | 3 | 4;
  }
  return out;
}

export function buildMetrics(charter: {
  programmed?: boolean;
  met?: number;
  total?: number;
  done?: boolean;
} | null): CampaignMetrics {
  const met = charter && charter.programmed ? charter.met || 0 : 0;
  const total = (charter && charter.total) || 7;
  const chordTitleKey = !charter || !charter.programmed
    ? 'leg.awaitProgram'
    : met >= total
      ? 'leg.lira.reached'
      : 'leg.lira.progress';
  return {
    discipline: 0,
    supply: 0,
    compliance: 0,
    gentry: 0,
    tension: 0,
    harmonyScore: met,
    totalSealCost: 0,
    activeBridges: [],
    chordState: charter && charter.done ? 'GOLDEN_RESONANCE' : 'SLACK_CADENCE',
    chordTitleKey,
    marchProjection: '',
    charterMet: met,
    charterTotal: total,
  };
}
