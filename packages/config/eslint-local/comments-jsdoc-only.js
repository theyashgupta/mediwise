function isFunction(node) {
  return node?.type === "FunctionExpression" || node?.type === "ArrowFunctionExpression";
}

function isFunctionProperty(node) {
  return node.type === "Property" && isFunction(node.value);
}

function allowsValue(value) {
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

function isCallback(value) {
  return (
    value?.type === "CallExpression" &&
    value.callee.type === "Identifier" &&
    value.callee.name === "useCallback" &&
    isFunction(value.arguments[0])
  );
}

function allowsNode(node, options) {
  const isComponent = (id) => options.noComponents && /^[A-Z]/.test(id?.name);
  switch (node.type) {
    case "ExportNamedDeclaration":
    case "ExportDefaultDeclaration":
      return node.declaration && allowsNode(node.declaration, options);
    case "FunctionDeclaration":
    case "TSDeclareFunction":
      return !isComponent(node.id);
    case "ClassDeclaration":
    case "MethodDefinition":
      return true;
    case "ExpressionStatement": {
      if (node.expression.type !== "CallExpression") return false;
      const { callee } = node.expression;
      return (
        callee.type === "MemberExpression" &&
        !callee.computed &&
        callee.object.type === "Identifier" &&
        callee.property.type === "Identifier" &&
        options.allowCalls.includes(`${callee.object.name}.${callee.property.name}`)
      );
    }
    case "VariableDeclaration":
      return (
        node.kind === "const" &&
        node.declarations.every(({ id, init }) => {
          if (isFunction(init) || (options.web && isCallback(init))) return !isComponent(id);
          return (
            (id.type === "Identifier" && options.allowConstants.includes(id.name)) ||
            allowsValue(init)
          );
        })
      );
    default:
      return isFunctionProperty(node);
  }
}

function isAttached(source, comment, options) {
  const next = source.getTokenAfter(comment, { includeComments: true });
  if (!next || next.loc.start.line !== comment.loc.end.line + 1) return false;
  const previous = source.getTokenBefore(comment, { includeComments: true });
  if (previous?.loc.end.line === comment.loc.start.line) return false;
  let node = source.getNodeByRangeIndex(next.range[0]);
  while (node && node.range[0] === next.range[0]) {
    if (allowsNode(node, options)) return true;
    node = node.parent;
  }
  return false;
}

const pragma =
  /^\s*(?:eslint-disable-(?:next-line|line)|@ts-(?:expect-error|ignore|check|nocheck)|prettier-ignore|v8 ignore|istanbul ignore|\/\s*<reference)\b/;

function isPragma(comment) {
  const text = comment.value.trim();
  if (pragma.test(text)) return true;
  if (comment.type !== "Block") return false;
  if (/^eslint-(?:disable|enable)(?:\s|$)/.test(text)) return true;
  const directive = text.split(/\s+--+\s+/)[0];
  return (
    /^globals?\s+[\w$]+(?:\s*:\s*(?:true|false|readonly|writable|off))?(?:\s*,\s*[\w$]+(?:\s*:\s*(?:true|false|readonly|writable|off))?)*$/.test(
      directive,
    ) || /^eslint\s+["']?[@\w/-]+["']?\s*:\s*\[?\s*["']?(?:off|warn|error|[012])\b/.test(directive)
  );
}

const rule = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: {
          noComponents: { type: "boolean" },
          allowCalls: { type: "array", items: { type: "string" } },
          allowConstants: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const source = context.sourceCode;
    const web = context.options[0]?.noComponents ?? false;
    const options = {
      web,
      allowCalls: context.options[0]?.allowCalls ?? [],
      allowConstants: context.options[0]?.allowConstants ?? [],
      noComponents: web && context.filename.endsWith(".tsx"),
    };
    return {
      "Program:exit"() {
        for (const comment of source.getAllComments()) {
          if (["Hashbang", "Shebang"].includes(comment.type) || isPragma(comment)) continue;
          if (web && /^\*?\s*@vitest-environment\b/.test(comment.value)) continue;
          const jsdoc = comment.type === "Block" && comment.value.startsWith("*");
          if (jsdoc && isAttached(source, comment, options)) continue;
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
