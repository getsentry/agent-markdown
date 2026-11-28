const MARKDOWN_TYPES = ["text/markdown", "text/x-markdown"];
const HTML_TYPES = ["text/html", "application/xhtml+xml"];

/** The format an `Accept` header asks for, or `none` when it names neither. */
export type AcceptPreference = "markdown" | "html" | "none";

/**
 * Highest quality value the header gives any of `types`, or `undefined` when it
 * names none of them. Wildcards (`*\/*`, `text/*`) ask for neither format.
 */
function qualityFor(accept: string, types: readonly string[]): number | undefined {
  let best: number | undefined;
  for (const range of accept.split(",")) {
    const [mediaType = "", ...params] = range.split(";").map((part) => part.trim());
    if (!types.includes(mediaType.toLowerCase())) {
      continue;
    }
    const qParam = params.find((param) => /^q=/i.test(param));
    const parsed = qParam ? Number.parseFloat(qParam.slice(2)) : 1;
    const quality = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 1) : 1;
    best = best === undefined ? quality : Math.max(best, quality);
  }
  return best;
}

/**
 * Reads the format an `Accept` header prefers, by quality value. Markdown is
 * `text/markdown` or `text/x-markdown`; HTML is `text/html` or
 * `application/xhtml+xml`.
 *
 * A tie goes to Markdown: `text/markdown, text/html` is `markdown` and
 * `text/html, text/markdown;q=0.9` is `html`. `text/plain` is not Markdown,
 * because clients such as Axios send it by default.
 */
export function acceptPreference(accept: string | null | undefined): AcceptPreference {
  const header = accept ?? "";
  const markdown = qualityFor(header, MARKDOWN_TYPES);
  const html = qualityFor(header, HTML_TYPES);

  if (markdown === undefined && html === undefined) {
    return "none";
  }
  if (markdown === undefined || markdown === 0) {
    return "html";
  }
  return html === undefined || markdown >= html ? "markdown" : "html";
}
