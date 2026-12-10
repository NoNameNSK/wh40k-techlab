import { readFile } from 'node:fs/promises';
import { detachmentNames, roster, rosterDispositions, type Command, type PracticeRosterKey } from '@techlab/protocol';

export const practicePresets = {
  tyranids: 'd2537efeae366d59b7',
  knights: '7a64cb97dbe0b1e660',
  'tyranids-incursion': 'incursion-tyranids',
  'emperors-children': 'incursion-emperors-children',
} satisfies Record<Exclude<PracticeRosterKey, 'listhammer'>, string>;

export async function practiceRoster(preset: keyof typeof practicePresets): Promise<Extract<Command['action'], { type: 'setRoster' }>> {
  const file = new URL('../../playtest/league/' + practicePresets[preset] + '.json', import.meta.url);
  const raw = JSON.parse(await readFile(file, 'utf8'));
  return { type: 'setRoster', roster: roster.parse(raw.roster),
    dispositions: rosterDispositions.parse(raw.dispositions), detachments: detachmentNames.parse(raw.detachments) };
}
