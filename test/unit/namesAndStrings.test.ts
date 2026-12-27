import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Language, Parser } from '@willbooster/web-tree-sitter';
import { afterAll, expect, test } from 'vitest';

await Parser.init();
const language = await Language.load(fileURLToPath(new URL('../../tree-sitter-zig.wasm', import.meta.url)));
const parser = new Parser();
parser.setLanguage(language);

afterAll(() => parser.delete());

test.each([
  `//! container documentation
/// declaration documentation
const ordinary = 1;
const CamelCase = ordinary;
// ordinary comment
const ALL_CAPS = ordinary;
`,
  'const @"hello world" = "hello world";',
  String.raw`const @"a\nb" = "a\nb"; const character = '\n';`,
  `const Callback = fn (arg: api.inner.callback) void;
pub fn inspect(arg: api.one, nested: api.inner.two, plain: direct) void {
    const value = api.inner.value;
}
`,
])('parses %j without errors', (source) => {
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
  } finally {
    tree.delete();
  }
});

test('keeps each multiline string marker and its content together', () => {
  const source = readFileSync(new URL('../fixtures/multilineStrings.zig', import.meta.url), 'utf8');
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const literal = tree.rootNode.descendantsOfType('multiline_string')[0]!;
    expect(literal.namedChildren.map((node) => node.text)).toEqual([
      String.raw`\\  two leading spaces`,
      String.raw`\\// literal comment marker`,
      String.raw`\\`,
      String.raw`\\あ😀 literal \n and \\ text`,
    ]);
  } finally {
    tree.delete();
  }
});

test.each(['\n', '\r\n'])('retains empty multiline markers and excludes %j line endings', (newline) => {
  const source = ['const text =', String.raw`    \\`, String.raw`    \\tail`, ';'].join(newline);
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    const literal = tree.rootNode.descendantsOfType('multiline_string')[0]!;
    expect(literal.namedChildren.map((node) => node.text)).toEqual([String.raw`\\`, String.raw`\\tail`]);
  } finally {
    tree.delete();
  }
});
