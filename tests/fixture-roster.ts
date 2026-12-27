import { readFile } from 'node:fs/promises';
import { detachmentNames, roster, rosterDispositions, type Command } from '@techlab/protocol';

export const files = {
  tyranids: 'd2537efeae366d59b7',
  knights: '7a64cb97dbe0b1e660',
  'tyranids-incursion': 'incursion-tyranids',
  'emperors-children': 'incursion-emperors-children',
};

export async function rosterFixture(preset: keyof typeof files): Promise<Extract<Command['action'], { type: 'setRoster' }>> {
  const file = new URL('../playtest/league/' + files[preset] + '.json', import.meta.url);
  const raw = JSON.parse(await readFile(file, 'utf8'));
  return { type: 'setRoster', roster: roster.parse(raw.roster),
    dispositions: rosterDispositions.parse(raw.dispositions), detachments: detachmentNames.parse(raw.detachments) };
}
