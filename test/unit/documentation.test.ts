import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Language, Parser } from '@willbooster/web-tree-sitter';
import { afterAll, expect, test } from 'vitest';

await Parser.init();
const language = await Language.load(fileURLToPath(new URL('../../tree-sitter-zig.wasm', import.meta.url)));
const parser = new Parser();
parser.setLanguage(language);

afterAll(() => parser.delete());

test('parses documentation comments, ordinary comments, and strings without errors', () => {
  const tree = parser.parse(readFileSync(new URL('../fixtures/documentation.zig', import.meta.url), 'utf8'))!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
  } finally {
    tree.delete();
  }
});

test.each(['', '  '])('parses first-line documentation after a BOM with indentation %j', (indentation) => {
  const source = `\uFEFF${indentation}/// First-line documentation.\nconst D = bitpack struct { value: u8 };`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('doc_comment')[0]?.text).toBe('/// First-line documentation.');
  } finally {
    tree.delete();
  }
});

test.each(['//! Module.', '/// Declaration.', '// Ordinary.', '///', '//'])('ends %j before a CRLF', (comment) => {
  const tree = parser.parse(`${comment}\r\nconst a = 1;\r\n`)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.namedChild(0)?.text).toBe(comment);
  } finally {
    tree.delete();
  }
});

test.each([
  '/\nconst preserved = 1;\n',
  'const broken = /;\nconst preserved = 1;\n',
  'const broken = "/\nconst preserved = 1;\n',
])('recovers declarations after incomplete slash or string input: %j', (source) => {
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(true);
    expect(
      tree.rootNode.descendantsOfType('variable_declaration').some((node) => node.text === 'const preserved = 1;')
    ).toBe(true);
  } finally {
    tree.delete();
  }
});
