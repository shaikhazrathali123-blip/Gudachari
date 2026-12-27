import { describe, expect, it } from 'vitest';
import { CASES, type CaseContent } from '@/content';
import english from '@/content/english.json';
import { translate } from '@/game/ui/useSay';
import { doubt } from '@/server/accuse';
import { answerLie, confront } from '@/server/faceoff';

const book: Record<string, string> = english;

/** Everything anybody says in a case. Clues are in English, apart from what witnesses are quoted as saying. */
function spoken({ mission, clues, deductions, characters, dialogues }: CaseContent): string[] {
  const lines = [
    ...mission.opening.map((l) => l.text),
    ...mission.radio.map((l) => l.text),
    ...mission.objectives.flatMap((o) => (o.type === 'choice' ? o.lines.map((l) => l.text) : [])),
    ...mission.help.flatMap((h) => [h.nudge, h.plainly]),
    ...(mission.profile?.slots.map((s) => s.planted.quote) ?? []),
    ...(mission.night ? [mission.night.last.text, ...mission.night.questions.flatMap((q) => q.choices.map((c) => c.after?.text))] : []),
    ...(mission.credits ? [mission.credits.back.text, ...mission.credits.lines.map((l) => l.text)] : []),
    ...Object.values(clues).flatMap((c) => [c.thought, c.detail?.thought, c.kind === 'statement' ? c.text : undefined]),
    ...Object.values(deductions).map((d) => d.thought),
    ...Object.values(dialogues).flatMap((d) => Object.values(d.nodes).flatMap((n) => [n.text, ...n.choices.map((c) => c.text)])),
    ...Object.values(characters).flatMap(({ interrogation: i }) =>
      i
        ? [
            i.unmoved, i.wrongEvidence, i.nothingMore, i.lawyer?.text, i.crack?.text,
            ...i.statements.flatMap((s) => [s.text, s.believe, s.press.text, s.expose?.text, s.silence?.text, ...Object.values(s.replies)]),
          ]
        : [],
    ),
  ];
  return lines.filter((l): l is string => Boolean(l));
}

describe('spoken English', () => {
  it.each(Object.entries(CASES))('%s has English for every spoken line', (_, c) => {
    expect(spoken(c).filter((l) => !book[l])).toEqual([]);
  });

  it('is only used when it is chosen', () => {
    expect(translate('Aagandi.', 'te')).toBe('Aagandi.');
    expect(translate('Aagandi.', 'en')).toBe('Stop.');
    expect(translate('Nobody wrote this down.', 'en')).toBe('Nobody wrote this down.');
  });

  it('comes with every line of the face-off, right or wrong', () => {
    const mission = 'm01-ninth-line';
    const clues = CASES[mission]!.mission.clues;
    const flags = ['sleep-faces', 'sleep-mistakes', 'sleep-fine', 'lost-someone'];
    let now = confront(mission, 'nora', flags)!;
    const missing: string[] = [];
    const check = (f: typeof now) => missing.push(...[f.now.text, ...f.now.replies, ...f.said.map((l) => l.text)].filter((l) => !f.english[l]));
    check(now);
    while (!now.outcome) {
      const { step, kind, cards, replies } = now.now;
      const answers = kind === 'play' ? ['play'] : kind === 'reply' ? replies.map((_, i) => i) : cards;
      const results = [...answers, 'nothing-like-it'].map((answer) => answerLie({ mission, step, answer, wrong: 0, clues, flags })!);
      results.forEach(check);
      now = results.find((r) => r.outcome || r.now.step > step)!;
    }
    expect(missing).toEqual([]);
    // The website holds none of it, as it names the killer.
    expect(book['Athani peru nenu ee roju varaku eppudu vinaledu.']).toBeUndefined();
  });

  it('comes with the question about a wrong name', () => {
    for (const who of ['walt', 'mina', 'otto']) {
      const asked = doubt('m01-ninth-line', who)!;
      expect(asked.english[asked.text]).toBeTruthy();
    }
  });
});
