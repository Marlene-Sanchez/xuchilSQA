import * as ts from "typescript";
import * as fs from "fs";
import * as path from "path";

interface FunctionMetric {
  file: string;
  name: string;
  line: number;
  cyclomaticComplexity: number;
  predicateNodes: number;
  loc: number;
}

interface ClassCBO {
  file: string;
  name: string;
  coupledTypes: string[];
  cbo: number;
}

function calculateComplexity(node: ts.Node): { complexity: number; predicates: number } {
  let predicates = 0;

  function visit(n: ts.Node) {
    switch (n.kind) {
      case ts.SyntaxKind.IfStatement:
      case ts.SyntaxKind.ConditionalExpression:
      case ts.SyntaxKind.CaseClause:
      case ts.SyntaxKind.WhileStatement:
      case ts.SyntaxKind.ForStatement:
      case ts.SyntaxKind.ForInStatement:
      case ts.SyntaxKind.ForOfStatement:
      case ts.SyntaxKind.CatchClause:
        predicates++;
        break;
      case ts.SyntaxKind.BinaryExpression: {
        const binExpr = n as ts.BinaryExpression;
        if (
          binExpr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
          binExpr.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
          binExpr.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
        ) {
          predicates++;
        }
        break;
      }
    }
    ts.forEachChild(n, visit);
  }

  visit(node);
  return {
    complexity: predicates + 1,
    predicates,
  };
}

function analyzeFile(filePath: string, sourceCode: string): FunctionMetric[] {
  const sourceFile = ts.createSourceFile(
    filePath,
    sourceCode,
    ts.ScriptTarget.Latest,
    true
  );

  const metrics: FunctionMetric[] = [];

  function walk(node: ts.Node) {
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isArrowFunction(node) ||
      ts.isFunctionExpression(node)
    ) {
      let name = "anonymous";
      if (ts.isFunctionDeclaration(node) && node.name) {
        name = node.name.text;
      } else if (ts.isMethodDeclaration(node) && node.name) {
        name = node.name.getText(sourceFile);
      } else if (node.parent && ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
        name = node.parent.name.text;
      }

      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart());
      const endLine = sourceFile.getLineAndCharacterOfPosition(node.getEnd()).line;
      const { complexity, predicates } = calculateComplexity(node);

      metrics.push({
        file: filePath.replace(/\\/g, "/"),
        name,
        line: line + 1,
        cyclomaticComplexity: complexity,
        predicateNodes: predicates,
        loc: endLine - line + 1,
      });
    }

    ts.forEachChild(node, walk);
  }

  walk(sourceFile);
  return metrics;
}

function findTsFiles(dir: string): string[] {
  const files: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== ".next") {
        files.push(...findTsFiles(full));
      }
    } else if (entry.isFile() && (full.endsWith(".ts") || full.endsWith(".tsx"))) {
      files.push(full);
    }
  }
  return files;
}

function main() {
  const targets = ["src/app/api", "src/lib"];
  const allMetrics: FunctionMetric[] = [];

  for (const t of targets) {
    const targetPath = path.resolve(process.cwd(), t);
    if (fs.existsSync(targetPath)) {
      const files = findTsFiles(targetPath);
      for (const file of files) {
        const code = fs.readFileSync(file, "utf8");
        const rel = path.relative(process.cwd(), file);
        allMetrics.push(...analyzeFile(rel, code));
      }
    }
  }

  allMetrics.sort((a, b) => b.cyclomaticComplexity - a.cyclomaticComplexity);

  console.log("=== TOP 10 FUNCIONES MÁS COMPLEJAS (McCabe V(G)) ===");
  console.table(allMetrics.slice(0, 10));

  const jsonOutput = JSON.stringify(allMetrics.slice(0, 15), null, 2);
  fs.writeFileSync("metrics-static/metrics_output.json", jsonOutput, "utf8");
  console.log("Métricas exportadas a metrics-static/metrics_output.json");
}

main();
