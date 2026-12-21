const PROCESS_MODULES = new Set(["process", "node:process"]);
const WHOLE_MODULE = new Set(["ImportDefaultSpecifier", "ImportNamespaceSpecifier"]);
const ENV = "env";
const PROCESS = "process";
const GLOBAL_THIS = "globalThis";

const isKey = (node, computed, name) =>
  computed
    ? node.type === "Literal" && node.value === name
    : node.type === "Identifier" && node.name === name;

const isProcessImport = (node) =>
  node?.type === "AwaitExpression" &&
  node.argument.type === "ImportExpression" &&
  node.argument.source.type === "Literal" &&
  PROCESS_MODULES.has(node.argument.source.value);

const rule = {
  meta: {
    type: "problem",
    messages: {
      direct:
        "This library takes its configuration from its caller, never from process.env. Add a parameter to the Entry point the caller passes instead.",
    },
  },
  create(context) {
    const processNames = new Set([PROCESS]);
    const report = (node) => context.report({ node, messageId: "direct" });
    const isProcess = (node) => {
      if (node?.type === "Identifier") return processNames.has(node.name);
      if (node?.type === "MemberExpression") {
        return (
          node.object.type === "Identifier" &&
          node.object.name === GLOBAL_THIS &&
          isKey(node.property, node.computed, PROCESS)
        );
      }
      return isProcessImport(node);
    };
    return {
      Program(program) {
        for (const statement of program.body) {
          if (statement.type !== "ImportDeclaration") continue;
          if (!PROCESS_MODULES.has(statement.source.value)) continue;
          for (const specifier of statement.specifiers) {
            if (WHOLE_MODULE.has(specifier.type)) processNames.add(specifier.local.name);
            else if (specifier.type === "ImportSpecifier" && isKey(specifier.imported, false, ENV))
              report(specifier);
          }
        }
      },
      MemberExpression(node) {
        if (isProcess(node.object) && isKey(node.property, node.computed, ENV)) report(node);
      },
      VariableDeclarator(node) {
        if (!isProcess(node.init)) return;
        if (node.id.type === "Identifier") {
          processNames.add(node.id.name);
          return;
        }
        if (node.id.type !== "ObjectPattern") return;
        for (const property of node.id.properties) {
          if (property.type === "Property" && isKey(property.key, property.computed, ENV))
            report(property);
        }
      },
    };
  },
};
export default rule;
