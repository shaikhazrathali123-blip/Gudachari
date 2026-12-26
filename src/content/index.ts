import { z } from 'zod';
import harbourCharacters from './characters/harbour.json';
import testCharacters from './characters/tests.json';
import ninthLineClues from './clues/ninth-line.json';
import testClues from './clues/tests.json';
import ninthLineDeductions from './deductions/ninth-line.json';
import testDeductions from './deductions/tests.json';
import harbourDialogue from './dialogue/harbour.json';
import testDialogue from './dialogue/tests.json';
import ninthLine from './missions/m01-ninth-line.json';
import deadAir from './missions/t01-dead-air.json';
import training from './missions/t02-training.json';
import freeRoam from './missions/t03-free-roam.json';
import {
  type Character,
  type Clue,
  type Deduction,
  type Dialogue,
  type Mission,
  characterSchema,
  clueSchema,
  deductionSchema,
  dialogueSchema,
  missionSchema,
} from './schema';

/** One mission with everything it uses, looked up by id. */
export interface CaseContent {
  mission: Mission;
  clues: Record<string, Clue>;
  deductions: Record<string, Deduction>;
  characters: Record<string, Character>;
  dialogues: Record<string, Dialogue>;
}

const byId = <T extends { id: string }>(items: T[]): Record<string, T> =>
  Object.fromEntries(items.map((item) => [item.id, item]));

const all = {
  clues: byId(z.array(clueSchema).parse([...ninthLineClues, ...testClues])),
  deductions: byId(z.array(deductionSchema).parse([...ninthLineDeductions, ...testDeductions])),
  characters: byId(z.array(characterSchema).parse([...harbourCharacters, ...testCharacters])),
  dialogues: byId(z.array(dialogueSchema).parse([...harbourDialogue, ...testDialogue])),
};

function pick<T>(from: Record<string, T>, ids: string[], what: string): Record<string, T> {
  return Object.fromEntries(
    ids.map((id) => {
      const item = from[id];
      if (!item) throw new Error(`Unknown ${what} "${id}"`);
      return [id, item];
    }),
  );
}

export function buildCase(raw: unknown): CaseContent {
  const mission = missionSchema.parse(raw);
  const people = pick(all.characters, mission.characters, 'character');
  const talks = Object.values(people).flatMap((c) => c.dialogue ?? []);
  return {
    mission,
    clues: pick(all.clues, mission.clues, 'clue'),
    deductions: pick(all.deductions, mission.deductions, 'deduction'),
    characters: people,
    dialogues: pick(all.dialogues, talks, 'dialogue'),
  };
}

export const CASES: Record<string, CaseContent> = Object.fromEntries(
  [ninthLine, deadAir, training, freeRoam].map(buildCase).map((c) => [c.mission.id, c]),
);
