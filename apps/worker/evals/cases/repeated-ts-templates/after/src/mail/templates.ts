import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const FOLDER = join(__dirname, 'templates');

export type TemplateName = 'welcome' | 'receipt';

/** Reads a mail template and fills in its {{placeholders}}. */
export async function renderTemplate(name: TemplateName, values: Record<string, string>): Promise<string> {
  const source = readFileSync(join(FOLDER, `${name}.txt`), 'utf8');
  return source.replace(/{{(\w+)}}/g, (_match, key: string) => values[key] ?? '');
}

/** The first `max` characters of a mail, for the inbox preview. */
export function previewText(body: string, max = 90): string {
  const text = body.replace(/\s+/g, ' ').trim();
  return text.length <= max ? text : `${text.slice(max)}...`;
}
