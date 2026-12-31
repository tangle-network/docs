// The types a published npm package declares, read from its .d.ts files with the TypeScript parser. Nothing is built or
// type-checked: this returns what a reader of the declarations sees, with each member's doc comment.
import ts from 'typescript';

const K = ts.SyntaxKind;
const oneLine = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*;\s*$/, '').trim();

// A doc comment as plain text: { text, tags: Map(tag -> text) }.
function docOf(node) {
  const jsDoc = node.jsDoc?.at(-1);
  const plain = (c) => (ts.getTextOfJSDocComment(c) ?? '').replace(/\{@link(?:code|plain)?\s+([^}|]+?)(?:\s*\|\s*([^}]*))?\}/g, (_, target, label) => label ?? target);
  return { text: jsDoc ? plain(jsDoc.comment).trim() : '', tags: new Map((jsDoc?.tags ?? []).map((t) => [t.tagName.text, plain(t.comment).trim()])) };
}

export function declarations(pkg) {
  const types = new Map();
  for (const [path, src] of pkg.files) {
    if (!/^dist\/.*\.d\.ts$/.test(path)) continue;
    const file = ts.createSourceFile(path, src, ts.ScriptTarget.Latest, true);
    for (const n of file.statements) {
      if (![K.InterfaceDeclaration, K.ClassDeclaration, K.TypeAliasDeclaration].includes(n.kind) || !n.name) continue;
      if (!types.has(n.name.text)) types.set(n.name.text, []);
      types.get(n.name.text).push({ node: n, file });
    }
  }
  const text = (node, file) => oneLine(node.getText(file));

  function own(nodes, file, from) {
    return nodes.flatMap((m) => {
      if (m.modifiers?.some((x) => [K.PrivateKeyword, K.ProtectedKeyword, K.StaticKeyword].includes(x.kind)) || !m.name || m.name.kind !== K.Identifier) return [];
      const method = m.kind === K.MethodDeclaration || m.kind === K.MethodSignature || m.type?.kind === K.FunctionType;
      const head = m.type?.kind === K.FunctionType ? m.type : m;
      const params = method ? head.parameters.map((p) => text(p, file)) : null;
      return [{ name: m.name.text, method, optional: Boolean(m.questionToken), params, type: head.type ? text(head.type, file) : 'unknown', typeNode: head.type, doc: docOf(m), from, at: `${file.fileName}:${file.getLineAndCharacterOfPosition(m.getStart(file)).line + 1}` }];
    });
  }
  // Every public member of a type, its base types included. An overload keeps its last signature, the general one.
  function members(name, seen = new Set()) {
    const found = new Map();
    const add = (list) => { for (const m of list) if (!found.has(m.name) || found.get(m.name).from === m.from) found.set(m.name, m.doc.text || !found.has(m.name) ? m : { ...m, doc: found.get(m.name).doc }); };
    const node = (t, file) => {
      if (t.kind === K.TypeLiteral) add(own(t.members, file, name));
      else if (t.kind === K.IntersectionType) t.types.forEach((x) => node(x, file));
      else if (t.kind === K.ParenthesizedType) node(t.type, file);
      else if (t.kind === K.TypeReference && t.typeName.kind === K.Identifier) {
        const ref = t.typeName.text;
        if (['Partial', 'Readonly', 'Required'].includes(ref)) node(t.typeArguments[0], file);
        else if (['Omit', 'Pick'].includes(ref)) {
          const keys = new Set((t.typeArguments[1].types ?? [t.typeArguments[1]]).map((x) => x.literal?.text));
          if (t.typeArguments[0].kind === K.TypeReference) add(members(t.typeArguments[0].typeName.text, seen).filter((m) => keys.has(m.name) === (ref === 'Pick')));
        } else add(members(ref, seen));
      }
    };
    if (seen.has(name)) return [];
    const inner = new Set(seen).add(name);
    for (const { node: n, file } of types.get(name) ?? []) {
      if (n.kind === K.TypeAliasDeclaration) { seen = inner; node(n.type, file); continue; }
      add(own(n.members, file, name));
      for (const h of n.heritageClauses ?? []) for (const t of h.types) if (t.expression.kind === K.Identifier && (h.token === K.ExtendsKeyword)) add(members(t.expression.text, inner));
    }
    return [...found.values()];
  }
  return { has: (name) => types.has(name), members, doc: (name) => docOf((types.get(name) ?? [{ node: {} }])[0].node) };
}

// The first paragraph of a doc comment.
export const firstParagraph = (s) => s.split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
