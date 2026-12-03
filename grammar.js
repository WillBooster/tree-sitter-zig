/**
 * @file Zig grammar for tree-sitter
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  PAREN_DECLARATOR: -10,
  CONDITIONAL: -1,
  DEFAULT: 0,
  LOGICAL_OR: 1,
  LOGICAL_AND: 2,
  EQUAL: 3,
  BITWISE: 4,
  SHIFT: 5,
  ADD: 6,
  MULTIPLY: 7,
  UNARY: 8,
  STRUCT: 9,
  MEMBER: 10,
};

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
  /(i|u)(0|[1-9][0-9]*)/,
];

module.exports = grammar({
  name: 'zig',

  externals: $ => [$.doc_comment_content, $._empty_doc_comment_content, $._error_sentinel, $._declaration_name_colon],

  conflicts: $ => [
    [$.block_label, $._type_expression],
    [$.block_label, $.boolean],
    [$.for_expression],
    [$.while_expression],

    [$.expression, $._function_prototype],
    [$.expression, $.if_type_expression],
  ],

  extras: $ => [
    $.comment,
    $.doc_comment,
    $.container_doc_comment,
    /\s/,
  ],

  inline: $ => [
    $._reserved_identifier,
  ],

  precedences: $ => [
    [$.container_field, $._type_expression],
    [$._variable_declaration_expression_statement, $.assignment_expression],
    [$._variable_declaration_expression_statement, $._single_assignment_expression],
  ],

  supertypes: $ => [
    $.statement,
    $.expression,
  ],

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
      optional('pub'),
      'test',
      optional(choice($.string, $.identifier)),
      $.block,
    ),

    comptime_declaration: $ => prec(1, seq(
      optional('pub'),
      'comptime',
      $.block,
    )),

    container_field: $ => prec.right(prec.dynamic(1, seq(
      optional('comptime'),
      choice(
        seq(
          field('name', choice($.identifier, alias(choice($.builtin_type, $._reserved_identifier), $.identifier))),
          alias($._declaration_name_colon, ':'),
          field('type', choice($._type_expression, $.if_type_expression)),
        ),
        field('name', choice($._type_expression, $.if_type_expression)),
      ),
      optional($.byte_alignment),
      optional(seq('=', $.expression)),
    ))),

    variable_declaration: $ => seq(
      optional($._declaration_modifiers),
      $._variable_declaration_header,
      optional(seq('=', $.expression)),
      ';',
    ),

    _declaration_modifiers: $ => repeat1(choice('pub', 'export', seq('extern', optional($.string)), 'threadlocal', 'inline', 'noinline')),

    _variable_declaration_expression_statement: $ => choice(
      seq(
        $._variable_declaration_header,
        repeat(prec(1, seq(',', choice($._variable_declaration_header, $.expression)))),
        '=',
        $.expression,
        ';',
      ),
      seq(
        $.expression,
        choice(
          seq(
            $._assignment_operator,
            $.expression,
          ),
          seq(
            repeat1(prec(1, seq(',', choice($._variable_declaration_header, $.expression)))),
            '=',
            $.expression,
          ),
        ),
        ';',
      ),
    ),

    _variable_declaration_header: $ => prec(1, seq(
      choice('const', 'var'),
      $.identifier,
      optional(seq(
        ':',
        field('type', $._type),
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

    _function_prototype: $ => seq(
      'fn',
      optional(field('name', $.identifier)),
      field('parameters', $.parameters),
      optional($._declaration_attributes),
      field('type', choice(
        $._type_expression,
        $.if_type_expression,
        alias($._inferred_error_union_type, $.error_union_type),
      )),
    ),

    _inferred_error_union_type: $ => prec.left(-1, seq('!', field('ok', choice($._type_expression, $.if_type_expression)))),

    parameters: $ => seq('(', optionalCommaSep($.parameter), ')'),

    parameter: $ => choice(
      seq(
        optional(choice('noalias', 'comptime')),
        optional(seq(
          field('name', choice($.identifier, alias(choice($.builtin_type, $._reserved_identifier), $.identifier))),
          alias($._declaration_name_colon, ':'),
        )),
        field('type', $._type),
      ),
      '...',
    ),

    block: $ => seq(
      '{',
      repeat($.statement),
      '}',
    ),

    struct_declaration: $ => seq(
      optional($._container_layout),
      'struct',
      optional($._parenthesized),
      $._container_body,
    ),

    opaque_declaration: $ => seq(optional($._container_layout), 'opaque', $._container_body),

    enum_declaration: $ => seq(
      optional($._container_layout),
      'enum',
      optional($._parenthesized),
      $._container_body,
    ),

    union_declaration: $ => seq(
      optional($._container_layout),
      'union',
      optional(choice(
        $._parenthesized,
        seq('(', 'enum', optional($._parenthesized), ')'),
      )),
      $._container_body,
    ),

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
      alias($._variable_declaration_expression_statement, $.variable_declaration),
      $.if_statement,
      $.for_statement,
      $.while_statement,
      $.labeled_statement,
      prec(1, $.switch_expression),
    ),

    comptime_statement: $ => seq(
      'comptime',
      choice(
        $._block_expr_statement,
        alias($._variable_declaration_expression_statement, $.variable_declaration),
      ),
    ),

    nosuspend_statement: $ => seq('nosuspend', $._block_expr_statement),

    suspend_statement: $ => seq('suspend', $._block_expr_statement),

    defer_statement: $ => seq('defer', $._block_expr_statement),

    errdefer_statement: $ => seq('errdefer', optional($.payload), $._block_expr_statement),

    _block_expr_statement: $ => prec(1, choice(
      seq(optional($.block_label), $.block),
      $.expression_statement,
    )),

    block_expression: $ => prec(1, seq(optional($.block_label), $.block)),

    labeled_statement: $ => prec(1, seq(
      optional($.block_label),
      choice($.block, $.for_statement, $.while_statement),
    )),

    expression_statement: $ => seq(choice($.expression, $.assignment_expression), ';'),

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
      'else',
      optional($.payload),
      field('alternative', $.statement),
    ),

    for_statement: $ => seq(
      optional('inline'),
      $._for_prefix,
      $._conditional_body,
    ),

    _for_prefix: $ => seq(
      'for',
      '(',
      optionalCommaSep1(choice($.range_expression, $.expression)),
      ')',
      $.payload,
    ),

    while_statement: $ => seq(
      optional('inline'),
      $._while_prefix,
      $._conditional_body,
    ),

    _while_prefix: $ => seq(
      'while',
      '(',
      field('condition', $.expression),
      ')',
      optional($.payload),
      optional(seq(':', '(', choice($.expression, $.assignment_expression), ')')),
    ),

    _conditional_body: $ => choice(
      seq(
        field('body', $.block_expression),
        optional($.else_clause),
      ),
      seq(
        field('body', choice($.expression, $.assignment_expression)),
        choice(';', $.else_clause),
      ),
    ),

    payload: $ => seq('|', optionalCommaSep1(seq(optional('*'), $.identifier)), '|'),

    byte_alignment: $ => seq('align', '(', $.expression, optional(seq(':', $.expression, ':', $.expression)), ')'),

    address_space: $ => seq('addrspace', $._parenthesized),

    link_section: $ => seq('linksection', $._parenthesized),

    calling_convention: $ => seq('callconv', $._parenthesized),

    expression: $ => prec.right(choice(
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
      $._type_expression,
      $.struct_initializer,
      $.block,
    )),

    asm_expression: $ => seq(
      'asm',
      optional('volatile'),
      '(',
      $.expression,
      optional($.asm_output),
      ')',
    ),
    asm_output: $ => seq(':', optionalCommaSep($.asm_output_item), optional($.asm_input)),
    asm_output_item: $ => seq(
      '[',
      $.identifier,
      ']',
      choice($.string, $.multiline_string),
      '(',
      choice(seq('->', $._type_expression), $.identifier),
      ')',
    ),
    asm_input: $ => seq(':', optionalCommaSep($.asm_input_item), optional($.asm_clobbers)),
    asm_input_item: $ => seq(
      '[',
      $.identifier,
      ']',
      choice($.string, $.multiline_string),
      '(',
      $.expression,
      ')',
    ),
    asm_clobbers: $ => seq(':', $.expression),

    if_expression: $ => prec.right(seq(
      $._if_prefix,
      $.expression,
      optional($._else_expression),
    )),

    for_expression: $ => prec.right(seq(
      optional($.block_label),
      optional('inline'),
      $._for_prefix,
      $.expression,
      optional($._else_expression),
    )),

    while_expression: $ => prec.right(seq(
      optional($.block_label),
      optional('inline'),
      $._while_prefix,
      $.expression,
      optional($._else_expression),
    )),

    _else_expression: $ => prec.right(seq('else', optional($.payload), $.expression)),

    assignment_expression: $ => choice(
      $._single_assignment_expression,
      seq(
        field('left', $.expression),
        repeat1(seq(',', field('left', $.expression))),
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
      '=', '*=', '*%=', '*|=', '/=', '%=',
      '+=', '+%=', '+|=', '-=', '-%=', '-|=',
      '<<=', '<<|=', '>>=', '&=', '^=', '|=',
    ),

    unary_expression: $ => prec.left(PREC.UNARY, seq(
      field('operator', choice('!', '~', '-', '-%', '&')),
      field('argument', $.expression),
    )),

    binary_expression: $ => {
      const table = [
        ['or', PREC.LOGICAL_OR],
        ['and', PREC.LOGICAL_AND],
        ['==', PREC.EQUAL],
        ['!=', PREC.EQUAL],
        ['>', PREC.EQUAL],
        ['>=', PREC.EQUAL],
        ['<=', PREC.EQUAL],
        ['<', PREC.EQUAL],
        ['&', PREC.BITWISE],
        ['^', PREC.BITWISE],
        ['|', PREC.BITWISE],
        ['orelse', PREC.BITWISE],
        ['<<', PREC.SHIFT],
        ['>>', PREC.SHIFT],
        ['<<|', PREC.SHIFT],
        ['+', PREC.ADD],
        ['-', PREC.ADD],
        ['++', PREC.ADD],
        ['+%', PREC.ADD],
        ['-%', PREC.ADD],
        ['+|', PREC.ADD],
        ['-|', PREC.ADD],
        ['*', PREC.MULTIPLY],
        ['/', PREC.MULTIPLY],
        ['%', PREC.MULTIPLY],
        ['**', PREC.MULTIPLY],
        ['*%', PREC.MULTIPLY],
        ['*|', PREC.MULTIPLY],
        ['||', PREC.MULTIPLY],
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

    try_expression: $ => prec.left(PREC.UNARY, seq('try', $.expression)),

    catch_expression: $ => prec.left(PREC.BITWISE, seq(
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
        optionalCommaSep1(seq($.expression, optional(seq('...', $.expression)))),
        'else',
      ),
    ),

    _type: $ => prec(1, choice($._type_expression, $.if_type_expression)),

    _type_expression: $ => choice(
      $.anonymous_struct_initializer,
      $.labeled_type_expression,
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
    ),

    nullable_type: $ => prec(1, seq(
      '?',
      $._type,
    )),

    anyframe_type: $ => prec(1, seq(
      'anyframe',
      '->',
      $._type_expression,
    )),

    slice_type: $ => prec.right(1, seq(
      '[',
      optional(seq(
        ':',
        field('sentinel', $.expression),
      )),
      ']',
      optional($._pointer_modifiers),
      $._type,
    )),

    pointer_type: $ => prec.right(1, seq(
      choice(
        '*',
        seq(
          '[',
          '*',
          optional(choice('c', seq(':', $.expression))),
          ']',
        ),
      ),
      optional($._pointer_modifiers),
      $._type,
    )),

    _pointer_modifiers: $ => repeat1(choice(
      $.byte_alignment,
      $.address_space,
      'const',
      'volatile',
      'allowzero',
    )),

    array_type: $ => prec(1, seq(
      '[',
      $.expression,
      optional(seq(':', $.expression)),
      ']',
      $._type,
    )),

    error_union_type: $ => prec.right(2, seq(
      field('error', $._type_expression),
      '!',
      field('ok', choice($._type_expression, $.if_type_expression)),
    )),

    field_expression: $ => prec(PREC.MEMBER, seq(
      optional(field('object', $._type_expression)),
      '.',
      field('member', $.identifier),
    )),

    index_expression: $ => prec(PREC.MEMBER, seq(
      field('object', $._type_expression),
      '[',
      choice(
        field('index', $.expression),
        seq(
          field('index', $.range_expression),
          optional(seq(':', field('sentinel', $.expression))),
        ),
      ),
      ']',
    )),

    dereference_expression: $ => prec(PREC.MEMBER, seq($._type_expression, '.*')),

    null_coercion_expression: $ => prec(PREC.MEMBER, seq($._type_expression, '.?')),

    range_expression: $ => prec.right(PREC.MEMBER, seq(
      field('left', $.expression),
      '..',
      optional(field('right', $.expression)),
    )),

    call_expression: $ => prec(PREC.MEMBER, seq(
      field('function', $._type_expression),
      '(',
      optionalCommaSep($.expression),
      ')',
    )),

    anonymous_struct_initializer: $ => seq('.', $.initializer_list),

    struct_initializer: $ => prec(-1, seq($._type_expression, $.initializer_list)),

    initializer_list: $ => seq(
      '{',
      choice(
        optionalCommaSep($.field_initializer),
        optionalCommaSep($.expression),
      ),
      '}',
    ),

    field_initializer: $ => seq(
      '.',
      field('name', $.identifier),
      '=',
      field('value', $.expression),
    ),

    labeled_type_expression: $ => seq($.block_label, $.block),

    if_type_expression: $ => prec.right(seq(
      $._if_prefix,
      choice($._type_expression, $.if_type_expression),
      optional(seq('else', optional($.payload), choice($._type_expression, $.if_type_expression))),
    )),

    parenthesized_expression: $ => seq('(', $.expression, ')'),

    block_label: $ => prec.dynamic(1, seq(
      choice($.identifier, alias(choice($.builtin_type, $._reserved_identifier), $.identifier)),
      ':',
    )),
    break_label: $ => seq(':', $.identifier),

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
      optional(alias(token.immediate(prec(1, /[^\r\n]+/)), $.string_content)),
    ))),

    escape_sequence: _ => token(prec(1, seq(
      '\\',
      choice(
        /[^xuU]/,
        /\d{2,3}/,
        /x[0-9a-fA-F]{2,}/,
        /u\{[0-9a-fA-F]{1,6}\}/,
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

    integer: _ => {
      const separator = '_';
      const hex = /[0-9A-Fa-f]/;
      const oct = /[0-7]/;
      const bin = /[0-1]/;
      const decimal = /[0-9]/;
      const hexDigits = seq(repeat1(hex), repeat(seq(separator, repeat1(hex))));
      const octDigits = seq(repeat1(oct), repeat(seq(separator, repeat1(oct))));
      const binDigits = seq(repeat1(bin), repeat(seq(separator, repeat1(bin))));
      const decimalDigits = seq(repeat1(decimal), repeat(seq(separator, repeat1(decimal))));

      return token(choice(
        seq('0x', hexDigits),
        seq('0o', octDigits),
        seq('0b', binDigits),
        decimalDigits,
      ));
    },

    float: _ => {
      const separator = '_';
      const hex = /[0-9A-Fa-f]/;
      const decimal = /[0-9]/;
      const hexDigits = seq(repeat1(hex), repeat(seq(separator, repeat1(hex))));
      const decimalDigits = seq(repeat1(decimal), repeat(seq(separator, repeat1(decimal))));

      return token(choice(
        seq('0x', hexDigits, '.', hexDigits, optional(seq(/[pP][+-]?/, decimalDigits))),
        seq(decimalDigits, '.', decimalDigits, optional(seq(/[eE][+-]?/, decimalDigits))),
        seq('0x', hexDigits, /[pP][+-]?/, decimalDigits),
        seq(decimalDigits, /[eE][+-]?/, decimalDigits),
      ));
    },

    boolean: _ => choice('true', 'false'),

    builtin_type: _ => choice(...builtinTypes),

    error_type: $ => seq('error', '.', $.identifier),

    builtin_identifier: _ => /@[A-Za-z_][A-Za-z0-9_]*/,

    identifier: _ => token(choice(/[A-Za-z_][A-Za-z0-9_]*/, /@"([^"\\\n]|\\.)*"/)),
    _reserved_identifier: _ => choice(
      'undefined',
      'null',
      'true',
      'false',
    ),

    doc_comment: $ => seq('///', choice($.doc_comment_content, $._empty_doc_comment_content)),

    container_doc_comment: $ => seq('//!', choice($.doc_comment_content, $._empty_doc_comment_content)),

    comment: _ => token(seq('//', optional(choice(
      seq(/[^!/\n]/, /.*/),
      seq('//', /.*/),
    )))),
  },
});

function optionalCommaSep(rule) {
  return optional(optionalCommaSep1(rule));
}

function optionalCommaSep1(rule) {
  return seq(commaSep1(rule), optional(','));
}

function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}
