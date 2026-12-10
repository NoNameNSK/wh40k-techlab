import { registerHooks } from 'node:module';

const protocol = new URL('../packages/protocol/index.ts', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@techlab/protocol') return next(protocol.href, context);
    return next(specifier, context);
  },
});
