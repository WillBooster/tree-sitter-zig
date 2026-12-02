#include "tree_sitter/parser.h"

enum TokenType {
    DOC_COMMENT_CONTENT,
    EMPTY_DOC_COMMENT_CONTENT,
    ERROR_SENTINEL,
    DECLARATION_NAME_COLON,
    UNION_BACKING_OPEN,
    COMMENT,
    STRING_CONTENT_GUARD,
    DIVISION,
    DIVISION_ASSIGNMENT,
    DECLARATION_DOC_OPEN,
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

static inline bool at_eof(const TSLexer *lexer) { return lexer->lookahead == 0 && lexer->eof(lexer); }

static bool is_whitespace(int32_t character) {
    return character == ' ' || character == '\t' || character == '\n' || character == '\r' ||
           character == '\f';
}

static bool is_identifier_continue(int32_t character) {
    return (character >= 'A' && character <= 'Z') || (character >= 'a' && character <= 'z') ||
           (character >= '0' && character <= '9') || character == '_';
}

static bool scan_declaration_name_colon(TSLexer *lexer) {
    lexer->advance(lexer, false);
    lexer->result_symbol = DECLARATION_NAME_COLON;
    return true;
}

static bool union_header_starts_with_enum(TSLexer *lexer) {
    for (;;) {
        while (is_whitespace(lexer->lookahead)) lexer->advance(lexer, false);
        if (lexer->lookahead != '/') break;
        lexer->advance(lexer, false);
        if (lexer->lookahead != '/') return false;
        while (lexer->lookahead != '\n' && !at_eof(lexer)) lexer->advance(lexer, false);
    }
    for (const char *character = "enum"; *character != '\0'; character++) {
        if (lexer->lookahead != *character) return false;
        lexer->advance(lexer, false);
    }
    return !is_identifier_continue(lexer->lookahead);
}

static bool scan_union_backing_open(TSLexer *lexer) {
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    // A leading enum selects the tagged-union header before Zig parses an expression.
    if (union_header_starts_with_enum(lexer)) return false;
    lexer->result_symbol = UNION_BACKING_OPEN;
    return true;
}

static bool scan_doc_content(TSLexer *lexer, const bool *valid_symbols) {
    if (at_eof(lexer)) {
        if (!valid_symbols[EMPTY_DOC_COMMENT_CONTENT]) return false;
        lexer->result_symbol = EMPTY_DOC_COMMENT_CONTENT;
        return true;
    }
    if (!valid_symbols[DOC_COMMENT_CONTENT]) return false;
    do {
        int32_t character = lexer->lookahead;
        lexer->advance(lexer, false);
        if (character == '\n') break;
    } while (!at_eof(lexer));
    lexer->result_symbol = DOC_COMMENT_CONTENT;
    return true;
}

typedef struct {
    bool starts_line;
    bool may_follow_bom;
    uint32_t whitespace_columns;
} DocumentationLine;

static bool scan_declaration_doc(TSLexer *lexer, const bool *valid_symbols, DocumentationLine line) {
    if (!valid_symbols[DECLARATION_DOC_OPEN] || valid_symbols[ERROR_SENTINEL]) return false;
    // The adjusted column excludes an initial BOM and includes the three marker characters already read.
    if (!line.starts_line &&
        (!line.may_follow_bom || lexer->get_column(lexer) != line.whitespace_columns + 3)) return false;
    lexer->result_symbol = DECLARATION_DOC_OPEN;
    return true;
}

static bool scan_line_comment(TSLexer *lexer, const bool *valid_symbols, DocumentationLine line) {
    lexer->advance(lexer, false);
    if (lexer->lookahead == '!') return false;
    if (lexer->lookahead == '/') {
        lexer->advance(lexer, false);
        if (lexer->lookahead != '/') return scan_declaration_doc(lexer, valid_symbols, line);
    }
    if (!valid_symbols[COMMENT]) return false;
    while (lexer->lookahead != '\n' && !at_eof(lexer)) lexer->advance(lexer, false);
    lexer->result_symbol = COMMENT;
    return true;
}

static bool scan_slash(TSLexer *lexer, const bool *valid_symbols, DocumentationLine line) {
    if (lexer->lookahead != '/') return false;
    lexer->advance(lexer, false);
    if (lexer->lookahead == '/') return scan_line_comment(lexer, valid_symbols, line);
    if (valid_symbols[ERROR_SENTINEL]) return false;
    if (lexer->lookahead == '=') {
        if (!valid_symbols[DIVISION_ASSIGNMENT]) return false;
        lexer->advance(lexer, false);
        lexer->result_symbol = DIVISION_ASSIGNMENT;
        return true;
    }
    if (!valid_symbols[DIVISION]) return false;
    lexer->result_symbol = DIVISION;
    return true;
}

static DocumentationLine skip_whitespace(TSLexer *lexer, bool may_start_documentation) {
    DocumentationLine line = {0};
    if (may_start_documentation) {
        TSLexerPosition position;
        lexer->get_position(lexer, &position);
        line.starts_line = position.column == 0;
        line.may_follow_bom = position.row == 0 && position.bytes <= 3;
    }
    while (is_whitespace(lexer->lookahead)) {
        line.starts_line |= lexer->lookahead == '\n';
        line.whitespace_columns++;
        lexer->advance(lexer, true);
    }
    return line;
}

bool tree_sitter_zig_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    (void)payload;
    if (!valid_symbols[ERROR_SENTINEL] &&
        (valid_symbols[DOC_COMMENT_CONTENT] || valid_symbols[EMPTY_DOC_COMMENT_CONTENT])) {
        return scan_doc_content(lexer, valid_symbols);
    }
    // Literal string contents take priority over comment prefixes.
    if (valid_symbols[STRING_CONTENT_GUARD] && !valid_symbols[ERROR_SENTINEL] &&
        lexer->lookahead != '\n' && lexer->lookahead != '\r') return false;
    DocumentationLine line = skip_whitespace(lexer, valid_symbols[DECLARATION_DOC_OPEN]);
    if (!valid_symbols[ERROR_SENTINEL]) {
        if (lexer->lookahead == ':' && valid_symbols[DECLARATION_NAME_COLON]) {
            return scan_declaration_name_colon(lexer);
        }
        if (lexer->lookahead == '(' && valid_symbols[UNION_BACKING_OPEN]) {
            return scan_union_backing_open(lexer);
        }
    }
    return scan_slash(lexer, valid_symbols, line);
}
