import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Guard against user-visible English slipping past the dictionary. Scans every
 * UI source file (App, main and components) and fails on:
 * - JSX text with letters;
 * - string literals in user-visible JSX attributes (placeholder, title, aria-label, ...);
 * - prose-looking string or template literals anywhere in the file;
 * - `.message` (an Error's English text) rendered inside JSX, unless it is a
 *   MessageRef passed to `tRef`.
 * Message keys, CSS classes, ids, test ids and similar identifiers pass.
 * When a literal is deliberately not translated, add it to ALLOWED with a reason.
 */
const sources = import.meta.glob(["../*.tsx", "../components/**/*.{ts,tsx}", "!../**/*.test.*"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const ALLOWED: Record<string, string> = {
  USD: "currency code, same in every language",
  HKD: "currency code, same in every language",
  CNY: "currency code, same in every language",
  "NYSE ARCA": "exchange name, a proper noun",
  "Automatic dividend reinvestment": "DRIP note stored in the ledger; stored data stays English (docs/I18N.md)",
  "HistoryIssueList.tsx:group.message": "English issue text kept for history results saved before i18n",
  Escape: "DOM keyboard event key name, not user-visible copy",
};

const NON_VISIBLE_ATTRIBUTES = new Set([
  "className", "id", "htmlFor", "name", "type", "href", "role", "value", "key", "aria-labelledby",
  "aria-controls", "aria-live", "aria-describedby", "data-testid", "inputMode", "step", "min", "max",
  "pattern", "target", "rel", "autoComplete", "accept", "list", "textAnchor", "lang", "viewBox",
  "summaryKey", "dominantBaseline", "fill", "stroke", "d", "points", "preserveAspectRatio",
]);
const VISIBLE_ATTRIBUTES = new Set(["placeholder", "title", "aria-label", "alt", "label"]);

const hasWords = (text: string) => /[A-Za-z]{2,}/.test(text);
/** Keys, classes, ids, file names: lowercase identifiers joined by `.`, `-`, `_`, `/`, `:` or spaces. */
const looksLikeIdentifier = (text: string) => /^[a-z0-9][a-zA-Z0-9]*([.\-_/: ][a-zA-Z0-9]*)*[.\-_/: ]?$/.test(text) && !/^[a-z]+ [a-z]+ [a-z]+/.test(text);
const looksLikeProse = (text: string) =>
  hasWords(text) && !looksLikeIdentifier(text.trim()) && (/^[A-Z][a-z]/.test(text.trim()) || /[a-z]{2,} [a-z]{2,}/.test(text));

function findRawStrings(fileName: string, source: string): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const base = fileName.split("/").at(-1)!;
  const found: string[] = [];
  const report = (node: ts.Node, text: string) => {
    if (ALLOWED[text] || ALLOWED[`${base}:${text}`]) return;
    const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    found.push(`${base}:${line} ${JSON.stringify(text)}`);
  };
  const insideJsx = (node: ts.Node) => {
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (ts.isJsxExpression(parent)) return true;
      if (ts.isFunctionLike(parent)) return false;
    }
    return false;
  };

  const visit = (node: ts.Node): void => {
    const parent = node.parent;
    if (ts.isJsxText(node)) {
      const text = node.getText().replace(/\s+/g, " ").trim();
      if (hasWords(text)) report(node, text);
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isLiteralTypeNode(parent)) {
        // module specifiers and type literals are not displayed
      } else if (ts.isJsxAttribute(parent)) {
        const name = parent.name.getText();
        if (VISIBLE_ATTRIBUTES.has(name) ? hasWords(node.text) : !NON_VISIBLE_ATTRIBUTES.has(name) && looksLikeProse(node.text)) {
          report(node, node.text);
        }
      } else if (looksLikeProse(node.text)) {
        report(node, node.text);
      }
    } else if (ts.isTemplateExpression(node)) {
      const literal = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" ");
      if (looksLikeProse(literal)) report(node, node.getText());
    } else if (ts.isPropertyAccessExpression(node) && node.name.text === "message" && insideJsx(node) &&
      !(ts.isCallExpression(parent) && ["t", "tRef"].includes(parent.expression.getText()))) {
      report(node, node.getText());
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("UI strings", () => {
  it("scans the UI source files", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(8);
  });

  it("go through the dictionary instead of raw literals", () => {
    const found = Object.entries(sources).flatMap(([name, source]) => findRawStrings(name, source));
    expect(found).toEqual([]);
  });

  it("catch the kinds of literal they guard against", () => {
    const sample = `
      const label = "Total value";
      const node = <p title="Refresh rates">Hello world {error.message} {t("app.name")}</p>;
      const css = \`panel-\${id}\`;
      const ok = <input placeholder={t("form.example", { example: "VOO" })} className="primary wide" />;
    `;
    expect(findRawStrings("Sample.tsx", sample).map((entry) => entry.replace(/^\S+ /, ""))).toEqual([
      '"Total value"',
      '"Refresh rates"',
      '"Hello world"',
      '"error.message"',
    ]);
  });
});
