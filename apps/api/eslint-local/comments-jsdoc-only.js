function isFunction(node) {
  return node?.type === "FunctionExpression" || node?.type === "ArrowFunctionExpression";
}

function isFunctionProperty(node) {
  return node.type === "Property" && isFunction(node.value);
}

function allowsValue(value) {
  if (isFunction(value)) return true;
  if (value?.type === "ObjectExpression") return value.properties.some(isFunctionProperty);
  if (value?.type === "CallExpression" && value.callee.type === "Identifier") {
    return ["pgTable", "createMiddleware", "hourlyLimit"].includes(value.callee.name);
  }

  if (value?.type !== "CallExpression" && value?.type !== "NewExpression") return false;
  let root = value;
  while (root?.type === "CallExpression" && root.callee.type === "MemberExpression") {
    if (["parse", "safeParse", "parseAsync", "safeParseAsync"].includes(root.callee.property.name))
      return false;
    root = root.callee.object;
  }
  if (root?.type === "NewExpression") return root.callee.name === "Hono";
  while (root.type === "MemberExpression") root = root.object;
  return (
    root !== value &&
    root.type === "Identifier" &&
    (root.name === "z" || root.name.endsWith("Schema"))
  );
}

function allowsNode(node, allowConstants) {
  switch (node.type) {
    case "ExportNamedDeclaration":
    case "ExportDefaultDeclaration":
      return node.declaration && allowsNode(node.declaration, allowConstants);
    case "FunctionDeclaration":
    case "TSDeclareFunction":
    case "ClassDeclaration":
    case "MethodDefinition":
      return true;
    case "VariableDeclaration":
      return (
        node.kind === "const" &&
        node.declarations.every(
          ({ id, init }) =>
            (id.type === "Identifier" && allowConstants.includes(id.name)) || allowsValue(init),
        )
      );
    default:
      return isFunctionProperty(node);
  }
}

function isAttached(source, comment, allowConstants) {
  const next = source.getTokenAfter(comment, { includeComments: true });
  if (!next || next.loc.start.line !== comment.loc.end.line + 1) return false;
  const previous = source.getTokenBefore(comment, { includeComments: true });
  if (previous?.loc.end.line === comment.loc.start.line) return false;
  let node = source.getNodeByRangeIndex(next.range[0]);
  while (node && node.range[0] === next.range[0]) {
    if (allowsNode(node, allowConstants)) return true;
    node = node.parent;
  }
  return false;
}

const pragma =
  /^\s*(?:eslint(?:-disable(?:-next-line|-line)?|-enable|-env)?|globals?|@ts-(?:expect-error|ignore|check|nocheck)|prettier-ignore|v8 ignore|istanbul ignore|\/\s*<reference)\b/;

const rule = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: { allowConstants: { type: "array", items: { type: "string" } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const source = context.sourceCode;
    const allowConstants = context.options[0]?.allowConstants ?? [];
    return {
      "Program:exit"() {
        for (const comment of source.getAllComments()) {
          if (["Hashbang", "Shebang"].includes(comment.type) || pragma.test(comment.value))
            continue;
          const jsdoc = comment.type === "Block" && comment.value.startsWith("*");
          if (jsdoc && isAttached(source, comment, allowConstants)) continue;
          context.report({
            loc: comment.loc,
            message: jsdoc
              ? "Place JSDoc directly above a function, class, method, schema or supported constant."
              : "Use JSDoc for comments.",
          });
        }
      },
    };
  },
};

export default { rules: { "comments-jsdoc-only": rule } };
