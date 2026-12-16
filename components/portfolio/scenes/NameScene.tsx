import { GUTTER } from "./Scene";

/**
 * Scene one: the name at the size of a poster, and one sentence set against
 * the right margin. Nothing else — the two sides of the work are the next
 * scene's job, and putting them here would make the name share the stage.
 */
export function NameScene() {
  return (
    <header id="top" className={`${GUTTER} pb-16 pt-14 sm:pb-20 sm:pt-24`}>
      <h1 className="reveal font-serif text-name font-light">ttqteo</h1>
      <p
        className="reveal ml-auto mt-8 max-w-[26ch] font-serif text-xl leading-snug text-ink-soft sm:mt-10 sm:text-[1.7rem]"
        style={{ transitionDelay: "120ms" }}
      >
        I build software, write open source, and research security.
      </p>
    </header>
  );
}
