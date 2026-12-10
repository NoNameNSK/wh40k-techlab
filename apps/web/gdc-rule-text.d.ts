declare module 'virtual:gdc-rule-text' {
  type Block = { title?: string; subtitle?: string; text?: string; heading?: boolean };
  type Cards = Record<string, Block[]>;
  const catalog: Record<string, { army: Cards; detachments: Record<string, Cards> }>;
  export default catalog;
}
