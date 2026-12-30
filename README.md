# @willbooster/tree-sitter-zig

[![npm version](https://img.shields.io/npm/v/@willbooster/tree-sitter-zig.svg)](https://www.npmjs.com/package/@willbooster/tree-sitter-zig)
[![license](https://img.shields.io/npm/l/@willbooster/tree-sitter-zig.svg)](https://www.npmjs.com/package/@willbooster/tree-sitter-zig)
[![Test](https://github.com/WillBooster/tree-sitter-zig/actions/workflows/test.yml/badge.svg)](https://github.com/WillBooster/tree-sitter-zig/actions/workflows/test.yml)
[![Test rust](https://github.com/WillBooster/tree-sitter-zig/actions/workflows/test-rust.yml/badge.svg)](https://github.com/WillBooster/tree-sitter-zig/actions/workflows/test-rust.yml)
[![semantic-release](https://img.shields.io/badge/%20%20%F0%9F%93%A6%F0%9F%9A%80-semantic--release-e10079.svg)](https://github.com/semantic-release/semantic-release)
[![wbfy](https://img.shields.io/badge/wbfy-22.16.2-1e90ff.svg)](https://github.com/WillBooster/shared/tree/main/packages/wbfy)
[![crates.io](https://img.shields.io/crates/v/willbooster-tree-sitter-zig.svg)](https://crates.io/crates/willbooster-tree-sitter-zig)

Zig grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter), forked from
[tree-sitter-grammars/tree-sitter-zig](https://github.com/tree-sitter-grammars/tree-sitter-zig). We are grateful
to its authors and contributors. This is not an official release of that project.

This fork builds on the grammar of upstream's version 1.1.2 and generates the parser with the
[WillBooster/tree-sitter](https://github.com/WillBooster/tree-sitter) generator. The parser carries ABI `0x57420018`,
which upstream's tree-sitter runtimes reject. Tests use the WillBooster/tree-sitter runtime 62.0.7. Both Rust
and web runtimes must be at least 62.0.3. It parses as the parser in upstream's
1.1.2 packages does, with these exceptions:

- A range is a syntax error outside slice brackets, `for` operands, and `switch` cases. In these positions, `..` and
  `...` are interchangeable and produce a `range_expression`. A sentinel also requires a range,
  so `a[0:0]` is a syntax error. In `for (0..(n))`, `for (0..&x)`, and `for (0..-n)`, the expression
  after `..` is the right operand of the range. Upstream's packaged parser can use the open range as
  the start of a larger expression in these positions.
- Names that Zig predefines but does not reserve, such as `u8`, `void`, `true`, `null`, and `undefined`, are `identifier`
  nodes, as in Zig's own parser. `anytype`, `anyframe`, and `unreachable` are keywords.
- A `block_label` is the first child of the `block`, loop, or `switch_expression` that it labels, also in indices and
  slice bounds, instead of splitting the label colon into an index and a sentinel. The wrapper nodes `labeled_statement`,
  `labeled_type_expression`, and `block_expression` do not exist.
- A NUL character inside a token such as a string or a comment is part of that token, where upstream's lexer reports
  an error.
- Each `multiline_string_line` includes its `\\` marker and the text up to the line ending. An empty line contains
  only the marker. Comments between lines remain separate nodes.
- `///` and `//!` produce `doc_comment` and `container_doc_comment` nodes without children, which end before the line
  ending. Ordinary comments, including `////`, remain `comment` nodes. Code that handles every comment kind must match
  all three node types.

- Error sets are accepted directly as container field types, and pointer, slice and array element types may be conditional.
- `async`, `await`, and `usingnamespace` are ordinary identifiers. Removed `usingnamespace` declarations produce syntax
  errors. Assembly clobbers use an expression, including an anonymous struct
  initializer, as in Zig 0.16.
- The array multiplication operator `**` and the `errdefer` capture (`errdefer |err|`) were removed in Zig 0.17. As in
  Zig 0.17, `**T` is a pointer to a pointer and `a**b` is `a * *b`, a product with a pointer type. The `errdefer`
  capture is a syntax error.
- Container declarations expose a `layout` field for `extern`, `packed`, or an identifier such as the `bitpack`
  modifier from Zig 0.18 development builds. The parser accepts any identifier in this position without checking
  its spelling. In Zig 0.17.1, `bitpack` is an ordinary identifier, including in field names and expressions.
- Declaration modifiers (`pub`, `export`, `extern`, `threadlocal`, `inline`, `noinline`) and the `align`, `addrspace`,
  `linksection`, and `callconv` attributes of declarations and function types are accepted in any order and
  combination. Pointer alignment, including bit ranges such as `align(4:2:8)`, produces a `byte_alignment` node.
- `comptime` before a type without a name, as in `fn (comptime type) void`, is a `comptime_expression`.
- Quoted identifiers such as `@"hello world"` are `identifier` nodes without children.
- Types are not grouped under `type_expression` or `primary_type_expression` supertypes; `expression` lists them
  directly. A conditional type is an `if_expression`.
- Integer and floating-point literals are `number` nodes. They accept any letters, digits, and underscores after the first
  digit, without checking them against the base, so `0b12` is one `number`.
- The arguments of a call are in an `arguments` node, as those of a builtin call are.
- The operands of an assembly expression are `asm_operand` nodes in `asm_output` and `asm_input`.
- `catch` groups to the left like `orelse`, so `a catch b catch c` and `a catch b orelse c` nest the leftmost
  operation innermost.
- Boolean negation is a `unary_expression`. Inferred error unions (`!T`) occur only in function return types;
  their payload includes suffixes such as calls and field access (`!List(T)` or `!ns.Result`). Explicit error
  unions (`E!T`) retain their error and payload types.
- Empty `struct`, `opaque`, `enum`, and `union` declarations have no fields, instead of synthesized zero-width
  `container_field` and `identifier` nodes.
- Assignments occur in statement positions, loop continuations, and single-assignment switch prongs. They are
  `assignment_expression` nodes with `left`, `operator`, and `right` fields. A destructuring statement that starts with
  `const` or `var` is a `variable_declaration`; one that starts with an expression is an `assignment_expression`, in
  which each declared variable is a `variable_declaration` in the `left` field.
  Struct field initializers produce `field_initializer` nodes with `name` and `value` fields.
- Read the text of the `operator` field for the exact spelling. Compound assignments, comparisons, shifts, and some
  arithmetic operators share anonymous node types within each group. For example, `+=` and `*=` both have type
  `compound_assignment_operator`.

## Support Scope

This fork maintains only full parsing of open-source code, optimized for binary size and parse speed. The goal is a
correct tree, in linear time, for the open-source files that `script/parse-examples` pins. Syntax that none of those
files contains is out of scope and may yield `ERROR` or `MISSING` nodes or an incorrect tree; to get it supported, open
an issue that cites open-source code using it (repository, commit, path, and line). Any input parses without crashing or
failing to terminate. Invalid input may parse without `ERROR` or `MISSING` nodes. Incremental parsing is not supported,
and no queries (highlights, locals, injections, tags) are shipped. Node types, field names, and the trees that error
recovery produces may change; such changes are released as new major versions.

## Usage

The npm package ships `tree-sitter-zig.wasm` for
[@willbooster/web-tree-sitter](https://www.npmjs.com/package/@willbooster/web-tree-sitter) in the range `>=62.0.3`, which runs in Node.js, Bun, browsers, and Cloudflare Workers.
In Node.js and Bun, load the grammar from its path:

```js
import { fileURLToPath } from 'node:url';

import { Language, Parser } from '@willbooster/web-tree-sitter';

await Parser.init();
const parser = new Parser();
const wasmPath = fileURLToPath(import.meta.resolve('@willbooster/tree-sitter-zig/tree-sitter-zig.wasm'));
parser.setLanguage(await Language.load(wasmPath));
const tree = parser.parse('pub fn main() void {}\n');
```

In browsers, serve both `.wasm` files and load them by URL (the example uses Vite's `?url` imports):

```js
import zigUrl from '@willbooster/tree-sitter-zig/tree-sitter-zig.wasm?url';
import { Language, Parser } from '@willbooster/web-tree-sitter';
import runtimeUrl from '@willbooster/web-tree-sitter/web-tree-sitter.wasm?url';

await Parser.init({ locateFile: () => runtimeUrl });
const parser = new Parser();
parser.setLanguage(await Language.load(zigUrl));
```

Cloudflare Workers do not allow compiling Wasm at run time, so import both `.wasm` files as modules, with or without
Node.js compatibility:

```js
import zig from '@willbooster/tree-sitter-zig/tree-sitter-zig.wasm';
import { Language, Parser } from '@willbooster/web-tree-sitter';
import runtime from '@willbooster/web-tree-sitter/web-tree-sitter.wasm';

await Parser.init({ wasmModule: runtime });
const parser = new Parser();
parser.setLanguage(await Language.load(zig));
```

The package also ships `grammar.js` and the node types in `src/node-types.json`.
It includes `src/scanner.c`, which must be compiled with a parser regenerated from this grammar.

In Rust, depend on the [crate](https://crates.io/crates/willbooster-tree-sitter-zig) and on
[willbooster-tree-sitter](https://crates.io/crates/willbooster-tree-sitter), the runtime this package is tested and
fuzzed with:

```sh
cargo add willbooster-tree-sitter@62.0.7 --rename tree-sitter
cargo add willbooster-tree-sitter-zig --rename tree-sitter-zig
```

```rust
let mut parser = tree_sitter::Parser::new();
parser.set_language(&tree_sitter_zig::LANGUAGE.into())?;
```

## Development

```sh
mise install
bun install --frozen-lockfile
bun run test/ci-setup
bun run build/ci
bun run verify
bun run test
cargo test --locked
```

Run tree-sitter CLI commands through `script/tree-sitter`, such as `script/tree-sitter parse file.zig`. It runs the `WillBooster/tree-sitter` CLI at the runtime version locked in `Cargo.lock`. `@willbooster/web-tree-sitter` in `package.json` and `willbooster-tree-sitter` in `Cargo.lock` must stay at the same version (`test/unit/runtimeVersion.test.ts`).

After changing `grammar.js` or `tree-sitter.json`, run `bun run build/ci` and commit `src/`. Run `script/tree-sitter test` after editing a corpus fixture. When a grammar change or a moved pin in `script/parse-examples` alters which real-world Zig files fail to parse, run `script/parse-examples` to update `script/known-failures.txt` and review its diff before committing.

### References

- [Zig Grammar](https://ziglang.org/documentation/master/#Grammar)
