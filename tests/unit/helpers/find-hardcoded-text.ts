import ts from "typescript";

// Attributs et props dont la valeur est affichée ou lue à voix haute à une personne.
const textAttributes = new Set([
  "alt",
  "title",
  "placeholder",
  "label",
  "description",
  "hint",
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
  "closeLabel",
  "stopLabel",
  "completedLabel",
]);

const metadataFields = new Set(["title", "description"]);

export type Finding = { line: number; text: string };

/**
 * Relève le texte visible écrit en dur dans un fichier TSX : contenu des éléments,
 * attributs lus par une personne, titre et description des métadonnées.
 * Un texte sans aucune lettre (« · », « 42 % ») n'est pas linguistique : il est permis.
 */
export function findHardcodedText(code: string, fileName = "fixture.tsx"): Finding[] {
  const source = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const findings: Finding[] = [];

  const report = (node: ts.Node, text: string) => {
    if (!/\p{L}/u.test(text)) return;
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    findings.push({ line: line + 1, text: text.trim().replace(/\s+/g, " ") });
  };

  // Ne retient que les littéraux qui peuvent devenir la valeur de l'expression :
  // `status === "pending"` ou `t("title")` ne sont pas du texte affiché.
  const inspect = (node: ts.Expression | undefined): void => {
    if (!node) return;
    if (ts.isStringLiteralLike(node)) return report(node, node.text);
    if (ts.isTemplateExpression(node)) {
      report(node, [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" "));
      return node.templateSpans.forEach((span) => inspect(span.expression));
    }
    if (
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isNonNullExpression(node)
    ) {
      return inspect(node.expression);
    }
    if (ts.isConditionalExpression(node)) {
      inspect(node.whenTrue);
      return inspect(node.whenFalse);
    }
    if (ts.isBinaryExpression(node)) {
      const operator = node.operatorToken.kind;
      if (operator === ts.SyntaxKind.AmpersandAmpersandToken) return inspect(node.right);
      if (
        operator === ts.SyntaxKind.BarBarToken ||
        operator === ts.SyntaxKind.QuestionQuestionToken ||
        operator === ts.SyntaxKind.PlusToken
      ) {
        inspect(node.left);
        inspect(node.right);
      }
    }
  };

  const inspectMetadata = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && metadataFields.has(node.name.getText(source))) {
      inspect(node.initializer);
    }
    ts.forEachChild(node, inspectMetadata);
  };

  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      report(node, node.text);
    } else if (ts.isJsxExpression(node) && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      inspect(node.expression);
    } else if (ts.isJsxAttribute(node) && textAttributes.has(node.name.getText(source)) && node.initializer) {
      if (ts.isStringLiteral(node.initializer)) report(node.initializer, node.initializer.text);
      else if (ts.isJsxExpression(node.initializer)) inspect(node.initializer.expression);
    } else if (ts.isVariableDeclaration(node) && node.name.getText(source) === "metadata" && node.initializer) {
      inspectMetadata(node.initializer);
    }
    ts.forEachChild(node, visit);
  };

  visit(source);
  return findings;
}
