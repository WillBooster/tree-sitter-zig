#include "tree_sitter/parser.h"

enum TokenType {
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

static void skip_spaces(TSLexer *lexer, bool skip) {
    while (lexer->lookahead == ' ' || (lexer->lookahead >= '\t' && lexer->lookahead <= '\r')) {
        lexer->advance(lexer, skip);
    }
}

static inline bool is_word_character(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static bool starts_label_target(TSLexer *lexer);

// `[a:0]T` and `[a: {}]` differ only after the colon, so a label's colon is a token of its own.
bool tree_sitter_zig_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    (void)payload;
    if (!valid_symbols[LABEL_COLON]) return false;
    skip_spaces(lexer, true);
    if (lexer->lookahead != ':') return false;
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    lexer->result_symbol = LABEL_COLON;
    skip_spaces(lexer, false);
    while (lexer->lookahead == '/') {
        while (!at_line_end(lexer)) lexer->advance(lexer, false);
        skip_spaces(lexer, false);
    }
    return starts_label_target(lexer);
}

static bool starts_label_target(TSLexer *lexer) {
    const char *word;
    switch (lexer->lookahead) {
        case '{': return true;
        case 'f': word = "for"; break;
        case 'i': word = "inline"; break;
        case 's': word = "switch"; break;
        case 'w': word = "while"; break;
        default: return false;
    }
    while (*word) {
        if (lexer->lookahead != *word++) return false;
        lexer->advance(lexer, false);
    }
    return !is_word_character(lexer->lookahead);
}
