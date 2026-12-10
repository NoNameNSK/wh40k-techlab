import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const catalog = new URL('../../data/gdc-11th/', import.meta.url);
const rulesModule = 'virtual:gdc-rule-text';

export default defineConfig({
  plugins: [{
    name: 'gdc-rule-text',
    resolveId(id) {
      if (id === rulesModule) return '\0' + id;
    },
    async load(id) {
      if (id !== '\0' + rulesModule) return;
      const manifest = new URL('manifest.json', catalog);
      this.addWatchFile(fileURLToPath(manifest));
      const { commit, files } = JSON.parse(await readFile(manifest, 'utf8'));
      const factions = await Promise.all(files.map(async ({ id: faction }) => {
        const file = new URL(`${commit}/${faction}.json`, catalog);
        this.addWatchFile(fileURLToPath(file));
        const { rules } = JSON.parse(await readFile(file, 'utf8'));
        function collect(cards) {
          return Object.fromEntries(cards.map(card => [card.name.en, (card.rules ?? [])
            .filter(block => block.type !== 'image')
            .map(block => ({ title: block.title?.en, subtitle: block.subTitle?.en, text: block.text?.en,
              heading: block.type === 'header' }))]));
        }
        return [faction, { army: collect(rules?.army ?? []), detachments: Object.fromEntries(
          (rules?.detachment ?? []).map(entry => [entry.detachment, collect(entry.rules)])) }];
      }));
      return 'export default ' + JSON.stringify(Object.fromEntries(factions));
    },
  }],
});
