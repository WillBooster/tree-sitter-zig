#include "tree_sitter/parser.h"

#include <string.h>

enum TokenType {
    LINE_CONTENT,
    EMPTY_LINE_CONTENT,
    ERROR_SENTINEL,
    EXPRESSION_COLON,
    LABEL_COLON,
};

void *tree_sitter_zig_external_scanner_create(void) { return NULL; }

void tree_sitter_zig_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_zig_external_scanner_serialize(void *payload, char *buffer) {
    (void)payload;
    (void)buffer;
    return 0;
}

void tree_sitter_zig_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    (void)payload;
    (void)buffer;
    (void)length;
}

static inline bool at_line_end(const TSLexer *lexer) {
    return lexer->lookahead == '\n' || lexer->lookahead == '\r' || (lexer->lookahead == 0 && lexer->eof(lexer));
}

static bool scan_line_content(TSLexer *lexer) {
    lexer->result_symbol = EMPTY_LINE_CONTENT;
    while (!at_line_end(lexer)) {
        lexer->advance(lexer, false);
        lexer->result_symbol = LINE_CONTENT;
    }
    return true;
}

static void skip_spaces(TSLexer *lexer, bool skip) {
    while (lexer->lookahead == ' ' || (lexer->lookahead >= '\t' && lexer->lookahead <= '\r')) {
        lexer->advance(lexer, skip);
    }
}

static inline bool is_word_character(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

// Whether the text after a colon starts a construct that a label can precede.
static bool scan_label_target(TSLexer *lexer) {
    skip_spaces(lexer, false);
    while (lexer->lookahead == '/') {
        while (!at_line_end(lexer)) lexer->advance(lexer, false);
        skip_spaces(lexer, false);
    }
    if (lexer->lookahead == '{') return true;
    char word[7] = {0};
    for (unsigned length = 0; is_word_character(lexer->lookahead); length++) {
        if (length == sizeof word - 1) return false;
        word[length] = (char)lexer->lookahead;
        lexer->advance(lexer, false);
    }
    return !strcmp(word, "for") || !strcmp(word, "while") || !strcmp(word, "switch") || !strcmp(word, "inline");
}

// `[a:0]T` and `[a: {}]` differ only after the colon, so the scanner decides whether the colon ends a label.
static bool scan_colon(TSLexer *lexer, const bool *valid_symbols) {
    skip_spaces(lexer, true);
    if (lexer->lookahead != ':') return false;
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    bool is_label = valid_symbols[LABEL_COLON] && scan_label_target(lexer);
    lexer->result_symbol = is_label ? LABEL_COLON : EXPRESSION_COLON;
    return is_label || valid_symbols[EXPRESSION_COLON];
}

bool tree_sitter_zig_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    (void)payload;
    if (valid_symbols[ERROR_SENTINEL]) return false;
    if (valid_symbols[EXPRESSION_COLON] || valid_symbols[LABEL_COLON]) return scan_colon(lexer, valid_symbols);
    return valid_symbols[LINE_CONTENT] && scan_line_content(lexer);
}
