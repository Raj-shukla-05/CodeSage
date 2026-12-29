/** "getUserById" and "get_user_by_id" -> "getuserbyid get user by id", so that ordinary words find names in code. */
export function splitWords(text: string): string {
  return (text.match(/[\p{L}\p{N}_$]+/gu) ?? [])
    .flatMap((word) => {
      const parts = word
        .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2')
        .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
        .split(/[\s_$]+/)
        .filter(Boolean);
      return parts.length > 1 ? [parts.join(''), ...parts] : parts;
    })
    .join(' ')
    .toLowerCase();
}
