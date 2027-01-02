import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import ts from 'typescript';

const TYPES_FILE = new URL('../../packages/feeds/src/database.types.ts', import.meta.url);

/**
 * What the app's types rely on, one line per fact: each public table and view column (and whether a table's
 * column is nullable), each function's argument names (`?` when it has a default), and each enum's values.
 */
type Facts = Set<string>;

export function typeFacts(text = readFileSync(TYPES_FILE, 'utf8')): Facts {
  const source = ts.createSourceFile('database.types.ts', text, ts.ScriptTarget.Latest);
  const database = source.statements.find(
    (node): node is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(node) && node.name.text === 'Database',
  );
  const schema = member(database?.type, 'public');
  const facts: Facts = new Set();
  for (const table of properties(member(schema, 'Tables'))) {
    for (const col of properties(member(table.type, 'Row'))) {
      facts.add(`table ${table.name}: ${col.name}${isNullable(col.type) ? ' (nullable)' : ''}`);
    }
  }
  for (const view of properties(member(schema, 'Views'))) {
    for (const col of properties(member(view.type, 'Row'))) facts.add(`view ${view.name}: ${col.name}`);
  }
  for (const fn of properties(member(schema, 'Functions'))) {
    const args = member(fn.type, 'Args');
    for (const overload of args && ts.isUnionTypeNode(args) ? args.types : [args]) {
      const names = properties(overload).map((arg) => `${arg.name}${arg.optional ? '?' : ''}`);
      facts.add(`function ${fn.name}(${names.sort().join(', ')})`);
    }
  }
  for (const en of properties(member(schema, 'Enums'))) {
    const values = en.type && ts.isUnionTypeNode(en.type) ? en.type.types : [en.type];
    const labels = values.map((value) =>
      value && ts.isLiteralTypeNode(value) ? (value.literal as ts.StringLiteral).text : '?',
    );
    facts.add(`enum ${en.name}: ${labels.join(' | ')}`);
  }
  return facts;
}

export async function databaseFacts(db: PGlite): Promise<Facts> {
  const { rows } = await db.query<{ fact: string }>(FACTS);
  return new Set(rows.map((row) => row.fact));
}

const FACTS = `
  select format('%s %s: %s%s', case c.relkind when 'v' then 'view' else 'table' end, c.relname, a.attname,
           case when c.relkind <> 'v' and not a.attnotnull then ' (nullable)' else '' end) as fact
    from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v')
  union all
  select format('function %s(%s)', p.proname, coalesce((
           select string_agg(arg.name || case when arg.n > p.pronargs - p.pronargdefaults then '?' else '' end, ', '
                             order by arg.name)
             from (select name, row_number() over () as n
                     from unnest(p.proargnames, coalesce(p.proargmodes, array_fill('i'::"char", array[p.pronargs])))
                          as a(name, mode)
                    where mode in ('i', 'b', 'v')) arg), '')) as fact
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  union all
  select format('enum %s: %s', t.typname, string_agg(e.enumlabel, ' | ' order by e.enumsortorder))
    from pg_type t join pg_enum e on e.enumtypid = t.oid
   where t.typnamespace = 'public'::regnamespace
   group by t.typname`;

type Property = { name: string; optional: boolean; type: ts.TypeNode | undefined };

function properties(node: ts.TypeNode | undefined): Property[] {
  if (!node || !ts.isTypeLiteralNode(node)) return [];
  return node.members.filter(ts.isPropertySignature).map((prop) => ({
    name: (prop.name as ts.Identifier | ts.StringLiteral).text,
    optional: prop.questionToken !== undefined,
    type: prop.type,
  }));
}

function member(node: ts.TypeNode | undefined, name: string): ts.TypeNode | undefined {
  return properties(node).find((prop) => prop.name === name)?.type;
}

// `| null`, or `unknown`, which is how types Supabase can't map (tsvector) come out, and which includes null.
function isNullable(node: ts.TypeNode | undefined): boolean {
  if (node?.kind === ts.SyntaxKind.UnknownKeyword) return true;
  return (
    node !== undefined &&
    ts.isUnionTypeNode(node) &&
    node.types.some((type) => ts.isLiteralTypeNode(type) && type.literal.kind === ts.SyntaxKind.NullKeyword)
  );
}
