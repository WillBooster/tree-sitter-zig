/**
 * @file Zig grammar for tree-sitter
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const builtinTypes = [
  'bool',
  'f16',
  'f32',
  'f64',
  'f128',
  'void',
  'type',
  'anyerror',
  'anyopaque',
  'anytype',
  'noreturn',
  'isize',
  'usize',
  'comptime_int',
  'comptime_float',
  'c_short',
  'c_ushort',
  'c_int',
  'c_uint',
  'c_long',
  'c_ulong',
  'c_longlong',
  'c_ulonglong',
  'c_longdouble',
  /u0|[iu][1-9][0-9]*/,
];

module.exports = grammar({
  name: 'zig',

  externals: $ => [$._line_content, $._empty_line_content, $._error_sentinel, $._expression_colon, $._label_colon],

  // After an expression that is one identifier, the scanner decides whether a colon ends a label. A colon that can follow
  // an expression must therefore always be written as `expressionColon($)`, never as ':'.
  mergeableExternals: $ => [$._expression_colon],

  extras: $ => [
    $.comment,
    $.doc_comment,
    $.container_doc_comment,
    /\s/,
  ],

  inline: $ => [$._type_operand],

  precedences: $ => [
    ['member', 'error_union', 'prefix_type', 'curly', 'unary', 'multiply', 'add', 'shift', 'bitwise', 'equal', 'and', 'or'],
    // A statement ends the expression that a keyword starts, so `comptime a;` is a `comptime_statement`.
    [$._expression_or_assignment, $.comptime_expression],
    [$._expression_or_assignment, $.nosuspend_expression],
    [$._expression_or_assignment, $._else_expression],
    [$._expression_or_assignment, $.if_expression],
    [$._expression_or_assignment, $.for_expression],
    [$._expression_or_assignment, $.while_expression],
    // In `fn f() ?if (a) T {`, the brace starts the body of the function instead of an initializer of `T`, and in
    // `[]if (a) T else U{}`, the initializer belongs to the slice type.
    [$._if_type, $.if_expression],
    [$._if_type, $._else_expression],
  ],

  supertypes: $ => [
    $.statement,
    $.expression,
  ],

  // The generator can merge the states that accept one of these words after an expression with those that do not only if
  // no identifier can have the same text. Without `linksection` and `callconv`, the parser grows; reserving further
  // keywords merges no more states.
  reserved: {
    global: _ => ['else', 'align', 'addrspace', 'linksection', 'callconv'],
  },

  word: $ => $.identifier,

  rules: {
    source_file: $ => optional($._container_members),

    _container_members: $ => choice(
      seq(
        repeat1(choice(
          $.test_declaration,
          $.comptime_declaration,
          $.variable_declaration,
          $.function_declaration,
          seq($.container_field, ','),
        )),
        optional($.container_field),
      ),
      $.container_field,
    ),

    test_declaration: $ => seq(
      'test',
      optional(choice($.string, $.identifier)),
      $.block,
    ),

    comptime_declaration: $ => prec(1, seq('comptime', $.block)),

    container_field: $ => prec.right(seq(
      choice(
        seq($._named_declaration_prefix, field('type', $.expression)),
        field('name', $.expression),
      ),
      optional($.byte_alignment),
      optional($._initializer),
    )),

    _initializer: $ => seq('=', $.expression),

    _named_declaration_prefix: $ => prec(1, seq(
      optional(choice('comptime', 'noalias')),
      field('name', nameOrPrimitive($)),
      choice(':', alias($._label_colon, ':')),
    )),

    variable_declaration: $ => seq(
      optional($._declaration_modifiers),
      $._variable_declaration_header,
      optional($._initializer),
      ';',
    ),

    _declaration_modifiers: $ => repeat1(choice('pub', 'export', seq('extern', optional($.string)), 'threadlocal', 'inline', 'noinline')),

    _destructuring_declaration: $ => seq(
      $._variable_declaration_header,
      repeat(seq(',', choice($._variable_declaration_header, $.expression))),
      $._initializer,
      ';',
    ),

    _variable_declaration_header: $ => prec(1, seq(
      choice('const', 'var'),
      $.identifier,
      optional(seq(
        ':',
        field('type', $.expression),
      )),
      optional($._declaration_attributes),
    )),

    _declaration_attributes: $ => repeat1(choice($.byte_alignment, $.address_space, $.link_section, $.calling_convention)),

    function_declaration: $ => seq(
      optional($._declaration_modifiers),
      $._function_prototype,
      choice(
        ';',
        field('body', $.block),
      ),
    ),

    _function_prototype: $ => prec('prefix_type', seq(
      'fn',
      optional(field('name', $.identifier)),
      $._function_type,
    )),

    _function_type: $ => prec('prefix_type', seq(
      field('parameters', $.parameters),
      optional($._declaration_attributes),
      field('type', choice($._type_operand, alias($._inferred_error_union_type, $.error_union_type))),
    )),

    _inferred_error_union_type: $ => prec('prefix_type', seq('!', field('ok', $._type_operand))),

    _type_operand: $ => choice($.expression, alias($._if_type, $.if_expression)),

    _if_type: $ => prec.right('prefix_type', seq(
      $._if_prefix,
      $._type_operand,
      optional(seq($._else, $._type_operand)),
    )),

    parameters: $ => seq('(', optionalCommaSep($.parameter), ')'),

    parameter: $ => choice(
      seq(choice($._named_declaration_prefix, optional('noalias')), field('type', $.expression)),
      '...',
    ),

    block: $ => seq(
      optional($.block_label),
      '{',
      repeat($.statement),
      '}',
    ),

    struct_declaration: $ => seq(optional($._container_layout), 'struct', $._container_tail),

    opaque_declaration: $ => seq(optional($._container_layout), 'opaque', $._container_tail),

    enum_declaration: $ => seq(optional($._container_layout), 'enum', $._container_tail),

    union_declaration: $ => seq(
      optional($._container_layout),
      'union',
      choice($._container_tail, seq('(', 'enum', optional($._parenthesized), ')', $._container_body)),
    ),

    _container_tail: $ => seq(optional($._parenthesized), $._container_body),

    _container_layout: _ => choice('extern', 'packed', 'bitpack'),

    _container_body: $ => seq('{', optional($._container_members), '}'),

    _parenthesized: $ => seq('(', $.expression, ')'),

    error_set_declaration: $ => seq(
      'error',
      '{',
      optionalCommaSep($.identifier),
      '}',
    ),

    statement: $ => choice(
      $.comptime_statement,
      $.nosuspend_statement,
      $.suspend_statement,
      $.defer_statement,
      $.errdefer_statement,
      $.expression_statement,
      alias($._destructuring_declaration, $.variable_declaration),
      $.if_statement,
      $.for_statement,
      $.while_statement,
      prec(1, $.block),
      prec(1, $.switch_expression),
    ),

    comptime_statement: $ => seq(
      'comptime',
      choice(
        $._block_expr_statement,
        alias($._destructuring_declaration, $.variable_declaration),
      ),
    ),

    nosuspend_statement: $ => seq('nosuspend', $._block_expr_statement),

    suspend_statement: $ => seq('suspend', $._block_expr_statement),

    defer_statement: $ => seq('defer', $._block_expr_statement),

    errdefer_statement: $ => seq('errdefer', $._block_expr_statement),

    _block_expr_statement: $ => prec(1, choice($.block, $.expression_statement)),

    expression_statement: $ => seq($._expression_or_assignment, ';'),

    _expression_or_assignment: $ => choice($.expression, $.assignment_expression),

    if_statement: $ => seq(
      $._if_prefix,
      $._conditional_body,
    ),

    _if_prefix: $ => seq(
      'if',
      '(',
      field('condition', $.expression),
      ')',
      optional($.payload),
    ),

    else_clause: $ => seq(
      $._else,
      field('alternative', $.statement),
    ),

    for_statement: $ => seq(
      $._for_prefix,
      $._conditional_body,
    ),

    _for_prefix: $ => seq(
      optional($._loop_modifiers),
      'for',
      '(',
      optionalCommaSep1(choice($.range_expression, $.expression)),
      ')',
      $.payload,
    ),

    _loop_modifiers: $ => prec(1, choice($.block_label, seq(optional($.block_label), 'inline'))),

    while_statement: $ => seq(
      $._while_prefix,
      $._conditional_body,
    ),

    _while_prefix: $ => seq(
      optional($._loop_modifiers),
      'while',
      '(',
      field('condition', $.expression),
      ')',
      optional($.payload),
      optional(seq(':', '(', $._expression_or_assignment, ')')),
    ),

    _conditional_body: $ => choice(
      prec(1, seq(field('body', $.block), optional($.else_clause))),
      seq(
        field('body', $._expression_or_assignment),
        choice(';', $.else_clause),
      ),
    ),

    payload: $ => seq('|', optionalCommaSep1(seq(optional('*'), $.identifier)), '|'),

    byte_alignment: $ => seq('align', '(', $.expression, optional(seq(expressionColon($), $.expression, expressionColon($), $.expression)), ')'),

    address_space: $ => seq('addrspace', $._parenthesized),

    link_section: $ => seq('linksection', $._parenthesized),

    calling_convention: $ => seq('callconv', $._parenthesized),

    expression: $ => choice(
      $.asm_expression,
      $.if_expression,
      $.for_expression,
      $.while_expression,
      $.unary_expression,
      $.binary_expression,
      $.comptime_expression,
      $.nosuspend_expression,
      $.continue_expression,
      $.resume_expression,
      $.return_expression,
      $.break_expression,
      $.try_expression,
      $.catch_expression,
      $.anonymous_struct_initializer,
      $.error_set_declaration,
      $.parenthesized_expression,
      $.nullable_type,
      $.anyframe_type,
      $.slice_type,
      $.pointer_type,
      $.array_type,
      $.error_union_type,
      $.builtin_function,
      $.character,
      $.field_expression,
      $.index_expression,
      $.dereference_expression,
      $.null_coercion_expression,
      $.call_expression,
      prec.right(alias($._function_prototype, $.function_signature)),
      $.identifier,
      $.float,
      $.integer,
      $.boolean,
      $.error_type,
      'anyframe',
      'unreachable',
      'undefined',
      'null',
      $.string,
      $.multiline_string,
      $.builtin_type,
      $.struct_declaration,
      $.opaque_declaration,
      $.enum_declaration,
      $.union_declaration,
      $.switch_expression,
      $.struct_initializer,
      $.block,
    ),

    asm_expression: $ => seq(
      'asm',
      optional('volatile'),
      $._asm_operands,
    ),

    _asm_operands: $ => seq('(', $.expression, optional($.asm_output), ')'),

    asm_output: $ => seq(expressionColon($), optionalCommaSep($.asm_operand), optional($.asm_input)),

    asm_input: $ => seq(expressionColon($), optionalCommaSep($.asm_operand), optional($.asm_clobbers)),

    asm_operand: $ => seq(
      '[',
      $.identifier,
      ']',
      choice($.string, $.multiline_string),
      '(',
      optional('->'),
      $.expression,
      ')',
    ),

    asm_clobbers: $ => seq(expressionColon($), $.expression),

    if_expression: $ => prec.right(seq(
      $._if_prefix,
      $.expression,
      optional($._else_expression),
    )),

    for_expression: $ => prec.right(seq(
      $._for_prefix,
      $.expression,
      optional($._else_expression),
    )),

    while_expression: $ => prec.right(seq(
      $._while_prefix,
      $.expression,
      optional($._else_expression),
    )),

    _else_expression: $ => prec.right(seq($._else, $.expression)),

    _else: $ => seq('else', optional($.payload)),

    assignment_expression: $ => choice(
      $._single_assignment_expression,
      seq(
        field('left', $.expression),
        repeat1(seq(',', field('left', choice($.expression, alias($._variable_declaration_header, $.variable_declaration))))),
        field('operator', '='),
        field('right', $.expression),
      ),
    ),

    _single_assignment_expression: $ => seq(
      field('left', $.expression),
      field('operator', $._assignment_operator),
      field('right', $.expression),
    ),

    _assignment_operator: _ => choice(
      '=',
      '*=', '*%=', '*|=', '/=', '%=',
      '+=', '+%=', '+|=', '-=', '-%=', '-|=',
      '<<=', '<<|=', '>>=', '&=', '^=', '|=',
    ),

    unary_expression: $ => prec.left('unary', seq(
      field('operator', choice('!', '~', '-', '-%', '&')),
      field('argument', $.expression),
    )),

    binary_expression: $ => {
      const table = [
        ['or', 'or'],
        ['and', 'and'],
        ['==', 'equal'],
        ['!=', 'equal'],
        ['>', 'equal'],
        ['>=', 'equal'],
        ['<=', 'equal'],
        ['<', 'equal'],
        ['&', 'bitwise'],
        ['^', 'bitwise'],
        ['|', 'bitwise'],
        ['orelse', 'bitwise'],
        ['<<', 'shift'],
        ['>>', 'shift'],
        ['<<|', 'shift'],
        ['+', 'add'],
        ['-', 'add'],
        ['++', 'add'],
        ['+%', 'add'],
        ['-%', 'add'],
        ['+|', 'add'],
        ['-|', 'add'],
        ['*', 'multiply'],
        ['/', 'multiply'],
        ['%', 'multiply'],
        ['*%', 'multiply'],
        ['*|', 'multiply'],
        ['||', 'multiply'],
      ];

      return choice(...table.map(([operator, precedence]) => {
        return prec.left(precedence, seq(
          field('left', $.expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $.expression),
        ));
      }));
    },

    comptime_expression: $ => prec.right(seq('comptime', $.expression)),

    nosuspend_expression: $ => prec.right(seq('nosuspend', $.expression)),

    continue_expression: $ => prec.right(seq(
      'continue',
      optional($.break_label),
      optional($.expression),
    )),

    resume_expression: $ => prec.right(seq('resume', $.expression)),

    return_expression: $ => prec.right(seq('return', optional($.expression))),

    break_expression: $ => prec.right(seq(
      'break',
      optional($.break_label),
      optional($.expression),
    )),

    try_expression: $ => prec.left('unary', seq('try', $.expression)),

    catch_expression: $ => prec.left('bitwise', seq(
      $.expression,
      'catch',
      optional($.payload),
      $.expression,
    )),

    switch_expression: $ => seq(
      optional($.block_label),
      'switch',
      $._parenthesized,
      '{',
      optionalCommaSep($.switch_case),
      '}',
    ),
    switch_case: $ => seq(
      $._switch_case_exp,
      '=>',
      optional($.payload),
      choice($.expression, alias($._single_assignment_expression, $.assignment_expression)),
    ),
    _switch_case_exp: $ => seq(
      optional('inline'),
      choice(
        optionalCommaSep1(choice($.range_expression, $.expression)),
        'else',
      ),
    ),

    nullable_type: $ => prec('prefix_type', seq(
      '?',
      $._type_operand,
    )),

    anyframe_type: $ => prec('prefix_type', seq(
      'anyframe',
      '->',
      $._type_operand,
    )),

    slice_type: $ => prec('prefix_type', seq(
      '[',
      optional(seq(
        ':',
        field('sentinel', $.expression),
      )),
      ']',
      $._prefix_type_operand,
    )),

    pointer_type: $ => prec('prefix_type', seq(
      choice(
        '*',
        seq(
          '[',
          '*',
          optional(choice('c', seq(':', $.expression))),
          ']',
        ),
      ),
      $._prefix_type_operand,
    )),

    _prefix_type_operand: $ => prec('prefix_type', seq(optional($._pointer_modifiers), $._type_operand)),

    _pointer_modifiers: $ => repeat1(choice(
      $.byte_alignment,
      $.address_space,
      'const',
      'volatile',
      'allowzero',
    )),

    array_type: $ => prec('prefix_type', seq(
      '[',
      $.expression,
      optional(seq(expressionColon($), $.expression)),
      ']',
      $._prefix_type_operand,
    )),

    error_union_type: $ => prec.right('error_union', seq(
      field('error', $.expression),
      '!',
      field('ok', $._type_operand),
    )),

    field_expression: $ => prec('member', seq(
      optional(field('object', $.expression)),
      '.',
      field('member', $.identifier),
    )),

    index_expression: $ => prec('member', seq(
      field('object', $.expression),
      '[',
      choice(
        field('index', $.expression),
        seq(
          field('index', $.range_expression),
          optional(seq(expressionColon($), field('sentinel', $.expression))),
        ),
      ),
      ']',
    )),

    dereference_expression: $ => prec('member', seq($.expression, '.*')),

    null_coercion_expression: $ => prec('member', seq($.expression, '.?')),

    range_expression: $ => prec.right('member', seq(
      field('left', $.expression),
      choice('..', '...'),
      optional(field('right', $.expression)),
    )),

    call_expression: $ => prec('member', seq(
      field('function', $.expression),
      $.arguments,
    )),

    anonymous_struct_initializer: $ => seq('.', $.initializer_list),

    struct_initializer: $ => prec('curly', seq($.expression, $.initializer_list)),

    initializer_list: $ => seq(
      '{',
      optionalCommaSep(choice($.field_initializer, $.expression)),
      '}',
    ),

    field_initializer: $ => seq(
      '.',
      field('name', $.identifier),
      '=',
      field('value', $.expression),
    ),

    parenthesized_expression: $ => seq('(', $.expression, ')'),

    block_label: $ => seq(
      nameOrPrimitive($),
      alias($._label_colon, ':'),
    ),
    break_label: $ => seq(expressionColon($), $.identifier),

    arguments: $ => seq('(', optionalCommaSep($.expression), ')'),

    builtin_function: $ => seq(
      $.builtin_identifier,
      $.arguments,
    ),

    string: $ => seq(
      '"',
      repeat(choice(
        alias(token.immediate(prec(1, /[^\\"\n]+/)), $.string_content),
        $.escape_sequence,
      )),
      '"',
    ),

    multiline_string: $ => prec.right(repeat1(seq(
      '\\\\',
      choice(alias($._line_content, $.string_content), $._empty_line_content),
    ))),

    escape_sequence: _ => token(prec(1, seq(
      '\\',
      choice(
        /[^xu]/,
        /x[0-9a-fA-F]{2}/,
        /u\{[0-9a-fA-F]+\}/,
      ),
    ))),

    character: $ => seq(
      '\'',
      choice(
        alias(/[^'\n]/, $.character_content),
        $.escape_sequence,
      ),
      '\'',
    ),

    integer: _ => /[0-9][0-9A-Za-z_]*/,

    float: _ => token(prec(1, choice(
      /[0-9][0-9A-Fa-fx_]*\.[0-9A-Fa-f][0-9A-Fa-f_]*([eEpP][+-]?[0-9_]+)?/,
      /0x[0-9A-Fa-f_]+[pP][+-]?[0-9_]+/,
      /[0-9][0-9_]*[eE][+-]?[0-9_]+/,
    ))),

    boolean: _ => token(choice('true', 'false')),

    builtin_type: _ => token(choice(...builtinTypes)),

    error_type: $ => seq('error', '.', $.identifier),

    builtin_identifier: _ => /@[A-Za-z_][A-Za-z0-9_]*/,

    identifier: _ => token(choice(/[A-Za-z_][A-Za-z0-9_]*/, /@"([^"\\\n]|\\.)*"/)),

    doc_comment: _ => /\/\/\/([^\/\r\n][^\r\n]*)?/,

    container_doc_comment: _ => /\/\/![^\r\n]*/,

    comment: _ => /\/\/([^!\/\r\n][^\r\n]*|\/\/[^\r\n]*)?/,
  },
});

function expressionColon($) {
  return alias($._expression_colon, ':');
}

function nameOrPrimitive($) {
  return choice($.identifier, alias(choice($.builtin_type, $.boolean, 'undefined', 'null'), $.identifier));
}

function optionalCommaSep(rule) {
  return optional(optionalCommaSep1(rule));
}

function optionalCommaSep1(rule) {
  return choice(
    seq(repeat1(seq(rule, ',')), optional(rule)),
    rule,
  );
}
