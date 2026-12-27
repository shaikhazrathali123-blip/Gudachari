import { describe, expect, it } from 'vitest';
import { CASES } from '@/content';
import { POST as accusePost } from '@/app/api/accuse/route';
import { POST as answerPost } from '@/app/api/faceoff/route';
import { type CaseState, caseStateSchema, type Faceoff, newCaseState } from '@/game/missions/caseState';
import { type CaseEvent, cluesInWorld, currentObjective, holds, peopleNow, profileWords, radioLine, reduce, spotsNow } from '@/game/missions/engine';
import { ASSETS } from '@/game/world/assets';
import { HELP_SECONDS, helpLevel } from '@/game/ui/Help';
import { START, lay, lineStates } from '@/game/ui/match';
import { SET, STOPPED, clock, turnTo } from '@/game/ui/WatchPanel';
import { judge } from '@/server/accuse';
import { answerLie, confront } from '@/server/faceoff';

const id = 'm01-ninth-line';
const c = CASES[id]!;
const PROOF = ['nine-lines', 'gauge-roll', 'gate-record', 'recorder'];
const LIES = ['mina-statement', 'gauge-roll', 'gate-record', 2, 'nine-lines', 'play'];

const show = (evidence: string): CaseEvent => ({ type: 'show', evidence });
const BELIEVE: CaseEvent = { type: 'believe' };
const WAIT: CaseEvent = { type: 'wait' };
const ASK = 'Mimmalni konni prashnalu';
const OTTO = 'Modati nunchi sarigga';

/** Plays the mission the way a person does: by choosing words on screen. */
class Player {
  s: CaseState = newCaseState();
  do(...events: CaseEvent[]): this {
    for (const e of events) this.s = reduce(c, this.s, e);
    return this;
  }
  get now() {
    return currentObjective(c, this.s)?.id;
  }
  go(x: number, z: number) {
    return this.do({ type: 'tick', dt: 0.1, world: { player: { x, y: 0, z }, people: {} } });
  }
  take(...clues: string[]) {
    for (const clue of clues) {
      expect(cluesInWorld(c, this.s), clue).toContain(clue);
      this.do({ type: 'collect', clue });
    }
    return this;
  }
  turn(...clues: string[]) {
    for (const clue of clues) this.do({ type: 'detail', clue });
    return this;
  }
  talk(person: string, ...words: string[]) {
    this.do({ type: 'leave' }, { type: 'talk', person });
    for (const w of words) this.say(w);
    return this;
  }
  get node() {
    const t = this.s.talk;
    return t?.kind === 'dialogue' ? { id: t.node, ...c.dialogues[c.characters[t.person]!.dialogue!]!.nodes[t.node]! } : null;
  }
  choices() {
    return this.node?.choices.map((x, i) => ({ ...x, i })).filter((x) => holds(this.s, x.when)) ?? [];
  }
  say(words: string) {
    const choice = this.choices().find((x) => x.text.startsWith(words));
    expect(choice, `"${words}" can be said`).toBeDefined();
    return this.do({ type: 'choose', choice: choice!.i });
  }
  /** Answers one statement, returns what the person says and moves on. */
  answer(e: CaseEvent): string {
    this.do(e);
    const said = this.s.talk?.kind === 'question' ? this.s.talk.reply! : '';
    this.do({ type: 'continue' });
    return said;
  }
  link(a: string, b: string) {
    return this.do({ type: 'link', a, b });
  }
  nora(sleep = 'Mokhalu', lost = 'Avunu.') {
    return this.talk('nora', 'Thanks.', sleep, 'Meeru athanni', lost, 'Antha nammakam', 'Eppudu', 'High water', 'Chanipoyindi');
  }
  /** Answers a question about the night. */
  rebuild(question: string, text: string) {
    const choice = c.mission.night!.questions.find((q) => q.id === question)!.choices.findIndex((x) => x.text === text);
    return this.do({ type: 'rebuild', question, choice });
  }
  night() {
    return this.rebuild('where', 'Behind concrete').rebuild('how', 'The winch').rebuild('when', 'Hours later').do({ type: 'prove', spot: 'night' });
  }
  scene() {
    return this.go(0, 25).go(0, -57).take('nine-lines', 'hands', 'notebook', 'winch').night();
  }
  mina() {
    this.talk('mina', "I'm sorry", ASK);
    this.answer(WAIT);
    this.answer(show('notebook'));
    this.answer(BELIEVE);
    return this;
  }
  otto() {
    this.talk('otto', OTTO);
    this.answer(show('mina-photo'));
    return this;
  }
  firstHalf() {
    this.scene().nora().talk('walt').mina().otto();
    expect(this.now).toBe('closed');
    return this;
  }
  secondHalf() {
    this.do({ type: 'prove', spot: 'staff' }, { type: 'open', spot: 'watch' }).turn('watch');
    this.take('gauge-roll', 'gate-record').turn('gauge-roll', 'gate-record').link('watch', 'gauge-roll').link('hands', 'gate-record');
    return this;
  }
  face() {
    return this.do({ type: 'faceoff', faceoff: confront(id, 'nora', this.s.flags)! });
  }
  /** Breaks a lie, or fails to, and reads everything she says. */
  answerLie(answer: string | number): Faceoff {
    const { now, wrong } = this.s.faceoff!;
    const faceoff = answerLie({ mission: id, step: now.step, answer, wrong, clues: this.s.clues, flags: this.s.flags })!;
    this.do({ type: 'faceoff', faceoff });
    return faceoff;
  }
}

describe('The Ninth Line', () => {
  it('solves the whole mystery, step by step', () => {
    const p = new Player();
    expect(p.now).toBe('drive');
    expect(p.go(0, 25).now).toBe('look');
    expect(p.go(0, -57).now).toBe('search');
    p.take('nine-lines', 'notebook', 'winch', 'watch', 'hands', 'recorder').turn('notebook', 'winch');
    expect(p.now).toBe('night');
    expect(p.night().now).toBe('nora');
    p.nora().say('Thank you. Tea');
    expect(p.node!.text).toContain('Thondara ledu');
    expect(p.now).toBe('walt');
    p.talk('walt', 'Ee page', 'Ee winch', 'Mee peru');
    expect(p.now).toBe('mina');
    p.mina();
    expect(p.now).toBe('otto');
    p.otto();
    expect(p.now).toBe('closed');
    p.do({ type: 'decide', option: 1 });
    expect(p.now).toBe('staff');
    p.take('gauge-roll', 'gate-record').turn('camera', 'gauge-roll', 'gate-record');
    expect(p.do({ type: 'prove', spot: 'staff' }).now).toBe('water');
    expect(p.turn('watch').s.thought.text).toBe('Evaro time ni maarchesaru.');
    expect(p.link('watch', 'gauge-roll').now).toBe('gate');
    expect(p.link('hands', 'gate-record').now).toBe('mina-again');
    p.talk('mina', ASK);
    expect(p.answer(WAIT)).toContain('water office');
    expect(p.node!.id).toBe('guilt');
    p.say('Ledu. Mee valla');
    expect(p.now).toBe('accuse');

    expect(p.s.deductions.toSorted()).toEqual(Object.keys(c.deductions).toSorted());
    expect(p.s.clues.toSorted()).toEqual(Object.keys(c.clues).toSorted());
    expect(c.mission.extras.every((e) => holds(p.s, e.done))).toBe(true);
    expect(c.mission.gaps.filter((g) => holds(p.s, g.when))).toEqual([]);

    p.face();
    let last!: Faceoff;
    for (const x of LIES) last = p.answerLie(x);
    expect(last.outcome).toMatchObject({ verdict: 'solved' });
    expect(last.outcome!.text).toContain('Riya does not answer');
    p.do({ type: 'outcome', outcome: last.outcome! });
    expect(p.now).toBeUndefined();
  });

  it('plays the credits, and lets the player take the charge back', () => {
    const p = new Player().firstHalf().do({ type: 'decide', option: 0 });
    expect(p.s.credits).toBe(true);
    expect(p.now).toBe('closed');
    // Closing the page during the credits does not skip the choice.
    p.s = caseStateSchema.parse(JSON.parse(JSON.stringify(p.s)));
    p.do({ type: 'decide', option: 1 });
    expect(p.now).toBe('closed');
    p.do({ type: 'again' });
    expect(p.now).toBe('staff');
    expect(p.s.thought.text).toBe('Aagandi.');
    expect(p.do({ type: 'again' }).now).toBe('staff');
  });

  it('ends with the wrong person when the credits run out', () => {
    const p = new Player().firstHalf().do({ type: 'decide', option: 0 });
    const outcome = judge({ mission: id, suspect: c.mission.credits!.suspect, clues: p.s.clues })!;
    expect(p.do({ type: 'outcome', outcome }).s).toMatchObject({ credits: false, outcome: { verdict: 'wrong' } });
    // Nothing is lost: it goes back to the captain's question.
    expect(p.do({ type: 'return' }).s.outcome).toBeNull();
    expect(p.now).toBe('closed');
    expect(p.do({ type: 'decide', option: 1 }).now).toBe('staff');
  });

  it('never takes back the real ending', () => {
    const p = new Player().firstHalf().do({ type: 'decide', option: 1 }).secondHalf().talk('mina', ASK);
    p.answer(WAIT);
    p.do({ type: 'outcome', outcome: judge({ mission: id, suspect: 'nora', clues: PROOF })! });
    expect(p.do({ type: 'return' }).s.outcome).not.toBeNull();
  });

  it('never hints during the first half that the case is not over', () => {
    const p = new Player().firstHalf();
    expect(spotsNow(c, p.s)).toEqual([]);
    // The watch is fogged until later, so the real time cannot be seen yet.
    expect(p.take('watch').turn('watch').s.details).not.toContain('watch');
    const seen = [...c.mission.gaps, ...c.mission.extras].filter((x) => holds(p.s, x.when)).map((x) => x.text);
    expect(seen.join('\n')).not.toMatch(/gauge|gate|marked|harbour's own|lines like/i);
  });

  it.each(['walt', 'mina', 'otto'])('ends badly when %s is accused, and does not name the killer', (suspect) => {
    expect(confront(id, suspect, [])).toBeNull();
    const end = judge({ mission: id, suspect, clues: PROOF })!;
    expect(end.verdict).toBe('wrong');
    expect(end.text).not.toMatch(/Nirmala|Devi|engineer|\bshe\b/i);
  });

  it('needs all four pieces of proof', () => {
    expect(judge({ mission: id, suspect: 'nora', clues: PROOF })!.verdict).toBe('solved');
    for (const missing of PROOF) expect(judge({ mission: id, suspect: 'nora', clues: PROOF.filter((x) => x !== missing) })!.verdict).toBe('weak');
  });
});

describe('the profile', () => {
  it('opens after Nirmala has planted her ideas, and changes how Paidi answers', () => {
    const p = new Player().scene();
    expect(holds(p.s, c.mission.profile!.when)).toBe(false);
    p.nora();
    expect(holds(p.s, c.mission.profile!.when)).toBe(true);
    expect(p.talk('otto').node!.id).toBe('hello');
    expect(p.do({ type: 'profile', slot: 'place', option: 'outsider' }).talk('otto').node!.id).toBe('easy');
    expect(p.do({ type: 'profile', slot: 'place', option: 'works-here' }).talk('otto').node!.id).toBe('careful');
    expect(p.s.believed).toEqual(['outsider', 'works-here']);
  });

  it('breaks the nine victims when Meena reads the dates', () => {
    const p = new Player().scene().nora().talk('walt').do({ type: 'profile', slot: 'lines', option: 'nine-victims' });
    expect(profileWords(c, p.s, 'lines').open.map((o) => o.id)).not.toContain('nine-nights');
    p.mina();
    expect(p.s.profile.lines).toBeUndefined();
    expect(p.s.believed).toContain('nine-victims');
    expect(profileWords(c, p.s, 'lines').broken.map((o) => o.id)).toEqual(['nine-victims']);
    p.do({ type: 'profile', slot: 'lines', option: 'nine-victims' });
    expect(p.s.profile.lines).toBeUndefined();
    expect(p.do({ type: 'profile', slot: 'lines', option: 'nine-nights' }).s.profile.lines).toBe('nine-nights');
  });

  it("uses Nirmala's own words, exactly as she said them", () => {
    const lines = Object.values(c.dialogues['nora-talk']!.nodes).map((n) => n.text);
    for (const { planted } of c.mission.profile!.slots) expect(lines.some((l) => l.includes(planted.quote.replace(/^\.+/, ''))), planted.quote).toBe(true);
  });

  it('carries on where Nirmala was interrupted, without asking twice', () => {
    const p = new Player().talk('nora', 'Thanks.', 'Naa thappulu').talk('nora');
    expect(p.node!.id).toBe('hatred');
    expect(p.s.flags.filter((f) => f.startsWith('sleep-'))).toEqual(['sleep-mistakes']);
  });
});

describe('working things out with the hands', () => {
  it('needs all four clues before the night can be rebuilt', () => {
    const p = new Player().go(0, 25).go(0, -57).take('nine-lines', 'hands', 'notebook');
    expect(spotsNow(c, p.s)).toEqual([]);
    expect(spotsNow(c, p.take('winch').s).map((x) => x.id)).toEqual(['night']);
  });

  it('costs nothing to answer wrongly about the night, and cannot be skipped', () => {
    const p = new Player().go(0, 25).go(0, -57).take('nine-lines', 'hands', 'notebook', 'winch');
    const before = p.s;
    expect(p.rebuild('where', 'Out at sea').rebuild('how', 'He climbed').s).toBe(before);
    expect(p.rebuild('where', 'Behind concrete').do({ type: 'prove', spot: 'night' }).now).toBe('night');
    expect(p.night().now).toBe('nora');
    expect(p.s.thought.text).toContain('alankaram');
  });

  it('every answer about the night has something to say', () => {
    for (const q of c.mission.night!.questions) for (const x of q.choices) expect(x.after?.text, x.text).toBeTruthy();
  });

  it('gives Riya the watch at the car if she never picked it up', () => {
    const p = new Player().firstHalf().do({ type: 'decide', option: 1 }, { type: 'prove', spot: 'staff' });
    expect(p.s.clues).not.toContain('watch');
    expect(p.do({ type: 'open', spot: 'watch' }).turn('watch').s.details).toContain('watch');
    expect(spotsNow(c, p.s)).toEqual([]);
  });

  it('the photograph fits only with its long line on a long mark', () => {
    expect(lay(START).fits).toBe(false);
    expect(lay({ at: 5.15, scale: 1.03 })).toEqual({ at: 5, scale: 1, fits: true });
    expect(lay({ at: 10, scale: 1 }).fits).toBe(true);
    // One mark too high, everything lies on a mark, and only the long lines are wrong.
    expect(lay({ at: 6, scale: 1 }).fits).toBe(false);
    expect(lineStates({ at: 6, scale: 1 }).filter((x) => x === 'off')).toEqual([]);
    expect(lineStates({ at: 6, scale: 1 })[4]).toBe('wrong');
    expect(lineStates({ at: 5, scale: 1 }).every((x) => x === 'on')).toBe(true);
    // The buttons alone can reach it.
    let l = { ...START, fits: false };
    for (let i = 0; i < 40 && !l.fits; i++) l = lay({ at: l.at - (l.at > 5.1 ? 0.25 : 0), scale: l.scale + (l.scale < 0.99 ? 0.05 : 0) });
    expect(l.fits).toBe(true);
  });

  it('the watch is pulled to 23:18, going back or forward', () => {
    expect(clock(SET)).toBe('00:32');
    expect(clock(STOPPED)).toBe('23:18');
    expect(turnTo(STOPPED + 1.2)).toBe(STOPPED);
    expect(turnTo(0)).toBe(0);
    let m = SET;
    for (let i = 0; i < 30 && m !== STOPPED; i++) m = turnTo(m - 5);
    expect(m).toBe(STOPPED);
  });
});

describe("Naidu's help", () => {
  const advice = (p: Player) => c.mission.help.find((h) => !h.in && holds(p.s, h.when))?.nudge;
  it('comes in three steps', () => {
    expect([0, HELP_SECONDS - 1, HELP_SECONDS, HELP_SECONDS * 2, HELP_SECONDS * 3, 9999].map(helpLevel)).toEqual([0, 0, 1, 2, 3, 3]);
  });

  it('is there in every hands-on scene, and follows the case', () => {
    expect(c.mission.help.flatMap((h) => h.in ?? []).toSorted()).toEqual(['match', 'night', 'photo', 'watch']);
    const p = new Player().go(0, 25).go(0, -57);
    expect(advice(p)).toContain('chethulu');
    expect(advice(p.take('hands'))).toContain('pasupu');
    expect(advice(p.take('nine-lines', 'notebook', 'winch'))).toContain('oohinchandi');
    p.night().nora().talk('walt');
    p.mina();
    expect(advice(p)).toContain('Meena photo');
    p.otto();
    expect(advice(p)).toBeUndefined();
    expect(advice(p.do({ type: 'decide', option: 1 }))).toContain('Ilaanti geethalu');
  });
});

describe('questioning', () => {
  it('Meena is never lost by pressing, and opens when nobody speaks', () => {
    const p = new Player().scene().talk('mina', "I'm sorry", ASK);
    for (let i = 0; i < 20; i++) expect(p.answer({ type: 'press' })).toContain('Konchem time ivvandi');
    expect(p.s.suspects.mina).toMatchObject({ trust: 50, lawyer: false });
    expect(p.s.clues).not.toContain('mina-photo');
    expect(p.answer(WAIT)).toContain('Ardharaatri kalavali');
    expect(p.s.clues).toContain('mina-photo');
  });

  it('waiting does nothing for someone who has nothing to fill the silence with', () => {
    const p = new Player().talk('otto', OTTO);
    const before = p.s;
    expect(p.do(WAIT).s).toEqual(before);
  });

  it('Paidi has his own answer to each wrong card, and stays', () => {
    const p = new Player().scene();
    p.mina().talk('otto', OTTO);
    for (let i = 0; i < 9; i++) expect(p.answer(show('notebook'))).toContain('pusthakaalu');
    expect(p.answer(show('winch'))).toContain('tide vaalladi');
    expect(p.answer(show('mina-photo'))).toContain('lantern');
    expect(p.s.clues).toContain('camera');
  });

  it('reports Simhadri or protects him, and either way the case goes on', () => {
    const p = new Player().scene().talk('walt', 'Ee winch', 'Idi naa report');
    expect(p.choices().some((x) => x.text.startsWith('Ee winch'))).toBe(false);
  });
});

describe('the face-off', () => {
  const ready = () => new Player().firstHalf().do({ type: 'decide', option: 1 }).secondHalf();
  const facing = () => {
    const p = ready().talk('mina', ASK);
    p.answer(WAIT);
    return p.say('Meeru cheppina').face();
  };

  it('moves Nirmala to the end of the pier and takes the body away', () => {
    const p = facing();
    expect(peopleNow(c, p.s).find((x) => x.id === 'nora')!.position[2]).toBeLessThan(-55);
    expect(peopleNow(c, p.s).some((x) => x.id === 'otto')).toBe(false);
    expect(c.mission.props.filter((x) => holds(p.s, x.when)).some((x) => x.model === 'kneeling-man')).toBe(false);
  });

  it('never ends on a wrong choice, and she answers each wrong card in her own way', () => {
    const p = facing();
    for (let i = 1; i <= 12; i++) expect(p.answerLie('notebook')).toMatchObject({ wrong: i, outcome: null, now: { step: 0 } });
    expect(p.s.faceoff!.said[0]!.text).toContain('pusthakam');
    expect(p.answerLie('camera').said[0]!.text).toContain('Veepu');
    // A clue that is not one of the cards gets only a smile.
    expect(p.answerLie('winch').said[0]!.text).toContain('Navvuthundi');
    expect(p.answerLie('mina-statement').now.step).toBe(1);
  });

  it('offers three cards for each lie, all of which the player has', () => {
    const p = facing();
    for (const x of LIES) {
      const { now } = p.s.faceoff!;
      if (now.kind === 'proof') {
        expect(now.cards).toHaveLength(3);
        expect(now.cards).toContain(x);
        for (const card of now.cards) expect(p.s.clues, card).toContain(card);
      }
      p.answerLie(x);
    }
    expect(p.s.faceoff!.outcome!.verdict).toBe('solved');
  });

  it("uses the player's own answers, and only silence keeps the pressure on", () => {
    const p = facing();
    for (const x of LIES.slice(0, 3)) p.answerLie(x);
    const said = p.s.faceoff!.said.map((l) => l.text).join(' ');
    expect(said).toContain('inko mokham');
    expect(said).toContain('vadalaleka');
    expect(said).not.toContain('vanikindi');
    // Arguing makes her smile, and the choice comes back.
    expect(p.answerLie(0)).toMatchObject({ wrong: 1, now: { step: 3 } });
  });

  it('cannot be won with a clue the player does not have', () => {
    const p = facing();
    p.s = { ...p.s, clues: p.s.clues.filter((x) => x !== 'mina-statement') };
    expect(p.answerLie('mina-statement').wrong).toBe(1);
  });

  it('sends one lie at a time and never the answer', async () => {
    const post = async (route: typeof accusePost, body: object) => {
      const r = await route(new Request('http://localhost/', { method: 'POST', body: JSON.stringify({ mission: id, clues: [], flags: [], ...body }) }));
      return [r.status, await r.text()] as const;
    };
    const [status, text] = await post(accusePost, { suspect: 'nora' });
    expect(status).toBe(200);
    // The three cards are shown, but not which one works, what she says to the others, or any later lie.
    expect(text).not.toMatch(/breaks|right|unmoved|pusthakam|gauge-roll|Aidava/);
    expect(Object.keys(JSON.parse(text).faceoff.now).toSorted()).toEqual(['cards', 'close', 'kind', 'replies', 'step', 'text']);
    // Somebody asks a question before a wrong charge, unless it has already been made.
    for (const [who, words] of [['otto', 'engineer code'], ['mina', 'Editor'], ['walt', 'radio']] as const) {
      const asked = JSON.parse((await post(accusePost, { suspect: who }))[1]) as { doubt: { text: string } };
      expect(asked.doubt.text).toContain(words);
    }
    expect(JSON.parse((await post(accusePost, { suspect: 'otto', final: true }))[1])).toMatchObject({ verdict: 'wrong' });
    expect((await post(answerPost, { step: 0, answer: 'page', wrong: 0 }))[0]).toBe(200);
    expect((await post(answerPost, { step: 40, answer: 'page', wrong: 0 }))[0]).toBe(404);
    expect((await post(answerPost, { step: 'x' }))[0]).toBe(400);
  });

  it('keeps the answers out of everything the browser is given', () => {
    expect(JSON.stringify(c)).not.toMatch(/Aidava geetha|gauge nene repair|Bhayapadithe manushulu/);
  });
});

describe('the scene', () => {
  it('has a model for everything', () => {
    for (const x of [...Object.values(c.clues), ...c.mission.props]) expect(ASSETS[x.model], x.model).toBeDefined();
  });

  it('says each line when its moment comes, in order', () => {
    const p = new Player();
    for (let i = 0; i < 9; i++) p.do({ type: 'radio' });
    expect(p.s.radio).toBe(4);
    expect(radioLine(c, p.s)).toBeUndefined();
    p.go(0, 25).go(0, -57);
    expect(radioLine(c, p.s)!.text).toContain('prarthana');
  });

  it("repeats the killer's words in all three scenes", () => {
    expect(c.mission.opening.map((l) => l.text).join(' ')).toContain('Thondara ledu');
    expect(c.dialogues['nora-talk']!.nodes.bye!.text).toContain('Thondara ledu');
  });
});
