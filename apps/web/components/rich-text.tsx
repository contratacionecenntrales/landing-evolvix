import { Fragment, type ReactNode } from "react";

/** Inline **bold** (no HTML injection: plain text segments only). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>);
}

/** Minimal renderer for Jarvis answers: paragraphs, "- " bullet lists and bold. */
export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks = text.split(/\n{2,}/).filter((b) => b.trim());
  return (
    <div className={className}>
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        const bullets = lines.filter((l) => /^\s*[-•]\s+/.test(l));
        if (bullets.length && bullets.length >= lines.length - 1) {
          const head = lines.length > bullets.length ? lines[0] : null;
          return (
            <div key={i} className="mb-3 last:mb-0">
              {head ? <p className="mb-1">{inline(head)}</p> : null}
              <ul className="list-disc space-y-1 pl-5">{bullets.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-•]\s+/, ""))}</li>)}</ul>
            </div>
          );
        }
        return <p key={i} className="mb-3 whitespace-pre-line last:mb-0">{inline(b)}</p>;
      })}
    </div>
  );
}
