/** Remove the old editor's presentation tags without touching literal code or its text. */
export function normalizeNoteMarkdown(text: string): string {
  const cleanInline = (value: string) =>
    value.replace(
      /(`+)([\s\S]*?)\1(?!`)|<\/?(?:mark(?:\s+class="hl-(?:yellow|green|pink|blue|violet|mint|gray)")?|span(?:\s+class="tc-(?:yellow|green|pink|blue|violet|mint|gray)")?|u)>/g,
      (token, code) => (code ? token : ""),
    );
  let fence: { character: string; length: number } | null = null;
  let plain = "";
  let result = "";
  for (const line of text.split(/(?<=\n)/)) {
    const marker = line.replace(/\r?\n$/, "").match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      result += line;
      if (
        marker &&
        marker[1][0] === fence.character &&
        marker[1].length >= fence.length &&
        !marker[2].trim()
      )
        fence = null;
    } else if (marker) {
      result += cleanInline(plain) + line;
      plain = "";
      fence = { character: marker[1][0], length: marker[1].length };
    } else if (/^( {4}|\t)/.test(line)) {
      result += cleanInline(plain) + line;
      plain = "";
    } else plain += line;
  }
  return result + cleanInline(plain);
}
