/** What people write to ask CodeSage something. Not a mention: @codesage is a real person on GitHub. */
export const COMMAND = '/codesage';
const MAX_QUESTION = 2000;

/** Code blocks: ``` or ~~~ at the start of a line, up to the matching closing line. */
const FENCED = /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[^\n]*$/gm;

/** The question after "/codesage" at the start of a line, or null when the comment isn't for us. */
export function parseQuestion(body: string): string | null {
  // Someone showing the command in a code block isn't asking anything.
  const m = /^[ \t]*\/codesage(?=\s|$)([\s\S]*)/im.exec(body.replace(/\r\n/g, '\n').replace(FENCED, ''));
  return m ? m[1]!.trim().slice(0, MAX_QUESTION) || 'Explain this.' : null;
}

/** Hidden in every answer, so a retried job can tell it already answered. */
export const replyMarker = (commentId: number) => `<!-- codesage:reply=${commentId} -->`;

const ZERO_WIDTH = '\u200b';

/** Everything outside code: nothing in it may ping, link, embed, hide text or trigger another bot. */
function cleanProse(text: string): string {
  return text
    .replace(/!\[([^\]]*)\](\([^)]*\)|\[[^\]]*\])?/g, '$1')
    .replace(/\[([^\]]*)\](\([^)]*\)|\[[^\]]*\])/g, '$1')
    .replace(/^ {0,3}\[[^\]]+\]:.*$/gm, '')
    .replace(/(?:https?:\/\/|www\.)[^\s)>\]]+/gi, '(link removed)')
    .replace(/<(?=[a-z/!?])/gi, '&lt;')
    .replace(/@(?=[a-z0-9])/gi, '@' + ZERO_WIDTH)
    .replace(/#(?=\d)/g, '#' + ZERO_WIDTH)
    .replace(/^(\s*)\/(?=\w)/gm, '$1\\/');
}

/**
 * Makes an AI answer safe to post under CodeSage's name. The question, the thread and
 * the code are all written by others and may try to steer the answer, so it is
 * treated as untrusted text: code stays readable, everything else is defused.
 */
export function cleanAnswer(answer: string, maxChars = 3000): string {
  let text = answer.replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?(?:-->|$)/g, '').trim();
  if (text.length > maxChars) text = text.slice(0, maxChars).trimEnd() + ' …';

  const out: string[] = [];
  let last = 0;
  // Code blocks, and `inline code` on one line. Anything unbalanced counts as prose.
  for (const m of text.matchAll(new RegExp(`${FENCED.source}|(?<![\\\\\`])\`[^\`\\n]+\`(?!\`)`, 'gm'))) {
    out.push(cleanProse(text.slice(last, m.index)));
    // A ```suggestion block would get a commit button, but this code was never checked.
    out.push(m[0].replace(/^( {0,3}(?:`{3,}|~{3,}))[ \t]*suggestion[^\n]*/i, '$1'));
    last = m.index + m[0].length;
  }
  out.push(cleanProse(text.slice(last)));
  const cleaned = out.join('').trim();
  // Close a code block that was cut off, or the hidden marker after it would show up as code.
  const fences = cleaned.match(/^ {0,3}(?:`{3,}|~{3,})/gm) ?? [];
  return fences.length % 2 ? `${cleaned}\n${fences.at(-1)!.trim()}` : cleaned;
}
