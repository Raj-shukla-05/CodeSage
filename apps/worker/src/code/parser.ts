import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import Parser from 'web-tree-sitter';

/**
 * Reads one source file into what cross-file questions need: what it defines, imports,
 * exports and uses. Adapted from RepoSentinel (ADR 0011). Tree-sitter runs as WebAssembly:
 * Windows blocks native modules.
 */

export type Language = 'javascript' | 'typescript' | 'tsx' | 'python';
type Node = Parser.SyntaxNode;

const LANGUAGES: Record<string, Language> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
  py: 'python', pyi: 'python',
};
export const languageOf = (path: string): Language | null => LANGUAGES[/\.([a-z]+)$/i.exec(path)?.[1]?.toLowerCase() ?? ''] ?? null;

export interface CodeSymbol {
  name: string;
  kind: 'function' | 'class' | 'method' | 'type' | 'value';
  /** The class a method belongs to. */
  parent?: string;
  start: number;
  end: number;
}

export interface Import {
  /** Name in this file. */
  local: string;
  /** Name in the other file; "*" for the whole module. */
  imported: string;
  from: string;
}

export interface Use {
  name: string;
  line: number;
  /** Set for `name.member`. */
  member?: string;
}

export interface CodeFile {
  language: Language;
  /** Top-level definitions, and the methods of classes. */
  symbols: CodeSymbol[];
  imports: Import[];
  /** Names passed on from another file; "*" for all of them. */
  reExports: { exported: string; imported: string; from: string }[];
  /** Exported name -> name in this file. Python exports everything, so there it stays empty. */
  exports: Map<string, string>;
  uses: Use[];
  /** Every `something.member`, whatever the something is. */
  members: { member: string; line: number }[];
  /** Top-level statements: what surrounds code that is in no function. */
  statements: { start: number; end: number }[];
}

let ready: Promise<void> | undefined;
const loaded = new Map<Language, Promise<Parser.Language>>();

async function load(language: Language): Promise<Parser.Language> {
  await (ready ??= Parser.init());
  let l = loaded.get(language);
  if (!l) {
    const dir = join(dirname(createRequire(import.meta.url).resolve('tree-sitter-wasms/package.json')), 'out');
    l = Parser.Language.load(readFileSync(join(dir, `tree-sitter-${language}.wasm`)));
    loaded.set(language, l);
  }
  return l;
}

const startOf = (n: Node) => n.startPosition.row + 1;
const endOf = (n: Node) => n.endPosition.row + 1;
const unquote = (s: string) => s.replace(/^['"`]|['"`]$/g, '');

/** Null when it isn't a language we read. Code with mistakes in it is read as far as possible. */
export async function parseCode(path: string, text: string): Promise<CodeFile | null> {
  const language = languageOf(path);
  if (!language) return null;
  const grammar = await load(language);
  const parser = new Parser();
  parser.setLanguage(grammar);
  const tree = parser.parse(text);
  try {
    const root = tree.rootNode;
    const file: CodeFile = { language, symbols: [], imports: [], reExports: [], exports: new Map(), uses: [], members: [], statements: [] };
    file.statements = root.namedChildren.filter((n) => n.type !== 'comment').map((n) => ({ start: startOf(n), end: endOf(n) }));
    if (language === 'python') readPython(root, file);
    else readJs(root, file, text);
    return file;
  } finally {
    tree.delete();
    parser.delete();
  }
}

const isFunction = (n: Node | null) => n !== null && /^(arrow_function|function_expression|function|generator_function)$/.test(n.type);

function readJs(root: Node, file: CodeFile, text: string) {
  const importLines = new Set<number>();
  const add = (name: string, kind: CodeSymbol['kind'], n: Node, parent?: string) => file.symbols.push({ name, kind, start: startOf(n), end: endOf(n), ...(parent && { parent }) });

  const readClass = (n: Node, name: string) => {
    for (const m of n.childForFieldName('body')?.namedChildren ?? []) {
      const isMethod = m.type === 'method_definition' || (/^(public_)?field_definition$/.test(m.type) && isFunction(m.childForFieldName('value')));
      const id = m.childForFieldName('name') ?? m.childForFieldName('property');
      if (isMethod && id) add(id.text, 'method', m, name);
    }
  };

  /** Returns the names it defines. `whole` also covers a surrounding "export". */
  const declare = (n: Node, whole: Node, fallback?: string): string[] => {
    const name = n.childForFieldName('name')?.text ?? fallback;
    if (/^(function_declaration|generator_function_declaration|function_signature|arrow_function|function_expression|function)$/.test(n.type)) {
      if (!name) return [];
      add(name, 'function', whole);
      return [name];
    }
    if (/^(class|class_declaration|abstract_class_declaration)$/.test(n.type)) {
      if (!name) return [];
      add(name, 'class', whole);
      readClass(n, name);
      return [name];
    }
    if (/^(interface_declaration|type_alias_declaration|enum_declaration)$/.test(n.type) && name) {
      add(name, 'type', whole);
      return [name];
    }
    if (n.type === 'lexical_declaration' || n.type === 'variable_declaration') {
      const all = n.namedChildren.filter((d) => d.type === 'variable_declarator');
      return all.flatMap((d) => {
        const id = d.childForFieldName('name');
        if (id?.type !== 'identifier') return [];
        add(id.text, isFunction(d.childForFieldName('value')) ? 'function' : 'value', all.length === 1 ? whole : d);
        return [id.text];
      });
    }
    return [];
  };

  const specifiers = (clause: Node | undefined, type: string) =>
    (clause?.namedChildren ?? []).filter((s) => s.type === type).map((s) => {
      const name = unquote(s.childForFieldName('name')!.text);
      return { name, alias: unquote(s.childForFieldName('alias')?.text ?? name) };
    });

  for (const n of root.namedChildren) {
    if (n.type === 'import_statement') {
      for (let l = startOf(n); l <= endOf(n); l++) importLines.add(l);
      const source = n.childForFieldName('source');
      if (!source) continue;
      const from = unquote(source.text);
      for (const c of n.namedChildren.find((x) => x.type === 'import_clause')?.namedChildren ?? []) {
        if (c.type === 'identifier') file.imports.push({ local: c.text, imported: 'default', from });
        else if (c.type === 'namespace_import') file.imports.push({ local: c.namedChildren[0]?.text ?? '', imported: '*', from });
        else for (const s of specifiers(c, 'import_specifier')) file.imports.push({ local: s.alias, imported: s.name, from });
      }
    } else if (n.type === 'export_statement') {
      const source = n.childForFieldName('source');
      const clause = n.namedChildren.find((c) => c.type === 'export_clause');
      if (source) {
        for (let l = startOf(n); l <= endOf(n); l++) importLines.add(l);
        const from = unquote(source.text);
        // `export * as name` gives a module as a value: too indirect to follow.
        if (clause) for (const s of specifiers(clause, 'export_specifier')) file.reExports.push({ exported: s.alias, imported: s.name, from });
        else if (!n.namedChildren.some((c) => c.type === 'namespace_export')) file.reExports.push({ exported: '*', imported: '*', from });
        continue;
      }
      if (clause) {
        // Passing a name on is no use of it.
        for (let l = startOf(n); l <= endOf(n); l++) importLines.add(l);
        for (const s of specifiers(clause, 'export_specifier')) file.exports.set(s.alias, s.name);
      }
      const inner = n.childForFieldName('declaration') ?? n.childForFieldName('value');
      if (!inner) continue;
      const isDefault = n.children.some((c) => c.type === 'default');
      if (isDefault && inner.type === 'identifier') file.exports.set('default', inner.text);
      const names = declare(inner, n, isDefault ? 'default' : undefined);
      for (const name of names) file.exports.set(isDefault ? 'default' : name, name);
    } else declare(n, n);
  }

  if (/\b(require|import)\s*\(/.test(text)) {
    for (const call of root.descendantsOfType('call_expression')) {
      const fn = call.childForFieldName('function');
      const arg = call.childForFieldName('arguments')?.namedChildren[0];
      if (arg?.type !== 'string' || (fn?.type !== 'import' && fn?.text !== 'require')) continue;
      let up = call.parent;
      while (up && /^(await_expression|parenthesized_expression)$/.test(up.type)) up = up.parent;
      const target = up?.type === 'variable_declarator' ? up.childForFieldName('name') : null;
      const from = unquote(arg.text);
      if (target?.type === 'identifier') file.imports.push({ local: target.text, imported: '*', from });
      for (const p of target?.type === 'object_pattern' ? target.namedChildren : []) {
        const name = p.type === 'pair_pattern' ? p.childForFieldName('key')?.text : p.text;
        const local = p.type === 'pair_pattern' ? p.childForFieldName('value')?.text : p.text;
        if (name && local) file.imports.push({ local, imported: name, from });
      }
      if (target) importLines.add(startOf(call));
    }
  }

  const objects = new Set<number>();
  for (const m of root.descendantsOfType('member_expression')) {
    const [object, property] = [m.childForFieldName('object'), m.childForFieldName('property')];
    if (!property) continue;
    file.members.push({ member: property.text, line: startOf(property) });
    if (object?.type !== 'identifier') continue;
    objects.add(object.id);
    file.uses.push({ name: object.text, line: startOf(object), member: property.text });
  }
  for (const id of root.descendantsOfType(['identifier', 'type_identifier', 'shorthand_property_identifier']))
    if (!objects.has(id.id) && !importLines.has(startOf(id))) file.uses.push({ name: id.text, line: startOf(id) });
}

function readPython(root: Node, file: CodeFile) {
  const importLines = new Set<number>();

  const visit = (n: Node, whole: Node, parent?: string) => {
    if (n.type === 'decorated_definition') {
      const inner = n.childForFieldName('definition');
      if (inner) visit(inner, n, parent);
      return;
    }
    const name = n.childForFieldName('name')?.text;
    const range = { start: startOf(whole), end: endOf(whole) };
    if (n.type === 'function_definition' && name) file.symbols.push({ name, kind: parent ? 'method' : 'function', ...range, ...(parent && { parent }) });
    else if (n.type === 'class_definition' && name && !parent) {
      file.symbols.push({ name, kind: 'class', ...range });
      for (const c of n.childForFieldName('body')?.namedChildren ?? []) visit(c, c, name);
    } else if (n.type === 'expression_statement' && !parent) {
      const left = n.namedChildren.find((c) => c.type === 'assignment')?.childForFieldName('left');
      if (left?.type === 'identifier') file.symbols.push({ name: left.text, kind: 'value', ...range });
    } else if (!parent && /^(if_statement|elif_clause|else_clause|try_statement|except_clause|finally_clause|with_statement|block)$/.test(n.type)) {
      for (const c of n.namedChildren) visit(c, c);
    }
  };
  for (const n of root.namedChildren) visit(n, n);

  for (const n of root.descendantsOfType(['import_statement', 'import_from_statement'])) {
    for (let l = startOf(n); l <= endOf(n); l++) importLines.add(l);
    const module = n.childForFieldName('module_name');
    for (const c of n.namedChildren) {
      if (module && c.id === module.id) continue;
      const name = c.type === 'aliased_import' ? c.childForFieldName('name')?.text : c.type === 'dotted_name' ? c.text : null;
      const alias = c.type === 'aliased_import' ? c.childForFieldName('alias')?.text : undefined;
      if (c.type === 'wildcard_import' && module) file.reExports.push({ exported: '*', imported: '*', from: module.text });
      if (!name) continue;
      // `import a.b` is used as `a.b.name`: too rare to follow. With an alias it is an ordinary name.
      if (!module && (alias || !name.includes('.'))) file.imports.push({ local: alias ?? name, imported: '*', from: name });
      if (module) file.imports.push({ local: alias ?? name, imported: name, from: module.text });
    }
  }

  const skip = new Set<number>();
  for (const a of root.descendantsOfType('attribute')) {
    const [object, attribute] = [a.childForFieldName('object'), a.childForFieldName('attribute')];
    if (!attribute) continue;
    skip.add(attribute.id);
    file.members.push({ member: attribute.text, line: startOf(attribute) });
    if (object?.type !== 'identifier') continue;
    skip.add(object.id);
    file.uses.push({ name: object.text, line: startOf(object), member: attribute.text });
  }
  for (const k of root.descendantsOfType('keyword_argument')) {
    const name = k.childForFieldName('name');
    if (name) skip.add(name.id);
  }
  for (const id of root.descendantsOfType('identifier'))
    if (!skip.has(id.id) && !importLines.has(startOf(id))) file.uses.push({ name: id.text, line: startOf(id) });
}
