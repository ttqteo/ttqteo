import { roles } from "@/data/experience";
import { Scene, SceneHead } from "./Scene";

/**
 * Scene three: the work history the site has never carried.
 *
 * One sentence a role, not a bullet list: the CV is where the detail belongs,
 * and a recruiter reading this page wants the shape of five years in ten
 * seconds. There is no download — the CV is not published here (see
 * `data/experience.ts`), so the way to it is the contact scene.
 */
export function ExperienceScene() {
  return (
    <Scene id="experience" labelledBy="experience-title">
      <SceneHead
        id="experience-title"
        title="Experience"
        href="#contact"
        linkLabel="ask for the cv →"
      />
      <ol>
        {roles.map((role, i) => (
          <li
            key={`${role.company}-${role.dates}`}
            className="reveal grid grid-cols-1 gap-x-12 gap-y-3 border-t border-border py-8 sm:grid-cols-[180px_minmax(0,1fr)]"
            style={{ transitionDelay: `${Math.min(i, 3) * 80}ms` }}
          >
            <p className="font-mono text-xs tabular-nums text-muted-foreground sm:pt-2">
              {role.dates}
            </p>
            <div>
              <h3 className="font-serif text-[1.75rem] leading-tight sm:text-[1.875rem]">
                {role.title}
              </h3>
              <p className="mt-1.5 font-mono text-xs uppercase tracking-[0.1em] text-brand">
                {role.company}
              </p>
              <p className="mt-4 max-w-[52ch] text-[17px] leading-relaxed text-ink-soft">
                {role.line}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Scene>
  );
}
