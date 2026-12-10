import { readFile } from 'node:fs/promises';
import ts from 'typescript';

type Point = { x: number; y: number };
const polygon = (coordinates: [number, number][]): Point[] => coordinates.map(([x, y]) => ({ x, y }));
const corner = (thicknessX: number, thicknessY: number) => polygon([
  [-0.46, -0.46], [thicknessX - 0.46, -0.46], [thicknessX - 0.46, 0.46 - thicknessY],
  [0.46, 0.46 - thicknessY], [0.46, 0.46], [-0.46, 0.46],
]);
const chamfered = (x: number, y: number, inset: number) => polygon([
  [-x + inset, -y], [x - inset, -y], [x, -y + inset], [x, y - inset],
  [x - inset, y], [-x + inset, y], [-x, y - inset], [-x, -y + inset],
]);

export async function readFootprints(file: string) {
  const tree = ts.createSourceFile('footprints.js', await readFile(file, 'utf8'), ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);
  const declarations = tree.statements.filter(ts.isVariableStatement).flatMap(statement => [...statement.declarationList.declarations]);
  const initializers = new Map(declarations.filter(declaration => ts.isIdentifier(declaration.name))
    .map(declaration => [declaration.name.getText(tree), declaration.initializer]));
  const field = (node: ts.ObjectLiteralExpression, name: string) =>
    node.properties.find((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && p.name.getText(tree) === name)?.initializer;
  function number(node: ts.Expression | undefined): number {
    if (node && ts.isNumericLiteral(node)) return Number(node.text);
    if (node && ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) return -number(node.operand);
    throw Error('Ожидалось статическое число шаблона');
  }
  function vertices(node: ts.Expression | undefined): Point[] {
    if (node && ts.isIdentifier(node)) return vertices(initializers.get(node.text));
    if (node && ts.isArrayLiteralExpression(node)) return node.elements.map(entry => {
      if (!ts.isObjectLiteralExpression(entry)) throw Error('Ожидалась вершина шаблона');
      return { x: number(field(entry, 'x')), y: number(field(entry, 'y')) };
    });
    if (node && ts.isCallExpression(node)) {
      const [x, y, inset] = node.arguments.map(number);
      switch (node.expression.getText(tree)) {
        case 'A': return corner(x, y);
        case 'L': return corner(0.25 / x, 0.25 / y);
        case 'U': return chamfered(x, y, inset);
        case 'S': return chamfered(0.48, x, y);
      }
    }
    throw Error('Неизвестный формат шаблона');
  }
  const templates = initializers.get('yt');
  if (!templates || !ts.isObjectLiteralExpression(templates)) throw Error('Таблица шаблонов террейна не найдена');
  return new Map(templates.properties.map(entry => {
    if (!ts.isPropertyAssignment(entry) || !ts.isObjectLiteralExpression(entry.initializer)) throw Error('Некорректный шаблон');
    return [entry.name.getText(tree), vertices(field(entry.initializer, 'polygon'))] as const;
  }));
}
