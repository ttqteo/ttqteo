import { PageFrame, PageTitle } from "@/components/page-frame";
import { CurrentlyBlock } from "@/components/portfolio/CurrentlyBlock";
import { ContactScene } from "@/components/portfolio/scenes/ContactScene";

export const metadata = { title: "about" };

const SKILL_GROUPS: { label: string; items: string[] }[] = [
  { label: "languages", items: ["TypeScript", "Python", "Go", "Java"] },
  {
    label: "backend",
    items: [
      "Spring Boot",
      "NestJS",
      "FastAPI",
      "Express",
      "JPA/Hibernate",
      "REST/OpenAPI",
    ],
  },
  { label: "frontend", items: ["Next.js", "React", "React Native"] },
  {
    label: "security & access",
    items: [
      "OAuth2/JWT",
      "RBAC/ABAC",
      "Ory Keto/Oathkeeper",
      "audit logging",
      "SIEM/SOC",
    ],
  },
  {
    label: "data & messaging",
    items: [
      "Postgres",
      "MongoDB",
      "Redis",
      "Kafka",
      "Pulsar",
      "Socket.IO",
      "LiveKit",
    ],
  },
  {
    label: "infra",
    items: [
      "Docker",
      "Kubernetes",
      "Helm",
      "ArgoCD",
      "GitHub Actions",
      "Prometheus/Grafana",
      "ELK",
      "AWS",
      "Nginx",
      "Linux",
    ],
  },
  {
    label: "architecture",
    items: [
      "microservices",
      "event-driven",
      "multi-tenant SaaS",
      "real-time systems",
      "observability",
      "system design",
    ],
  },
];

const EDUCATION: { years: string; what: string }[] = [
  { years: "2025–2027", what: "Master of Information Technology @ UIT-VNU" },
  { years: "2018–2022", what: "BSc Computer and Embedded System @ HCMUS" },
  { years: "2023–2025", what: "BA English Literature @ Hue University" },
];

/** A heading in serif, the way the year headings of the blog are set. */
function SectionTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mb-6 font-serif text-lane font-light">
      {children}
    </h2>
  );
}

/** A hairline row: a mono label in the 180px column, the text beside it. */
function LabelRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <li className="grid grid-cols-1 items-baseline gap-x-12 gap-y-1 border-t border-border py-5 sm:grid-cols-[180px_minmax(0,1fr)]">
      <span className="font-mono text-xs tabular-nums text-muted-foreground">
        {label}
      </span>
      <span className="min-w-0 font-serif text-lg leading-snug sm:text-xl">
        {children}
      </span>
    </li>
  );
}

export default function AboutPage() {
  return (
    // `own-footer` hides the shared footer: the page ends in the contact scene,
    // which carries the same links and the version line.
    <div className="own-footer">
      <PageFrame>
        <PageTitle title="About" />

        <div className="max-w-[60ch] font-serif text-xl leading-relaxed sm:text-2xl sm:leading-relaxed">
          <p>I&apos;m Tran Tu Quang.</p>
          <p className="mt-5 text-ink-soft">
            Master&apos;s student at UIT-VNU, researching software supply-chain
            security. Alongside that, backend engineer on distributed and
            real-time systems: cybersecurity, IAM, IoT, product platforms.
            Mostly Java/Spring Boot and Go, event-driven with Kafka, OAuth2/JWT
            and fine-grained authorization, ELK-based observability, plus the
            frontend work when a feature needs it.
          </p>
        </div>

        <CurrentlyBlock />

        <section aria-labelledby="education-title" className="mt-16 sm:mt-20">
          <SectionTitle id="education-title">Education</SectionTitle>
          <ul>
            {EDUCATION.map((e) => (
              <LabelRow key={e.years} label={e.years}>
                {e.what}
              </LabelRow>
            ))}
          </ul>
        </section>

        <section aria-labelledby="skills-title" className="mt-16 sm:mt-20">
          <SectionTitle id="skills-title">Skills</SectionTitle>
          <ul>
            {SKILL_GROUPS.map((group) => (
              <LabelRow key={group.label} label={group.label}>
                {group.items.join(" · ")}
              </LabelRow>
            ))}
          </ul>
        </section>
      </PageFrame>

      <ContactScene reveal={false} />
    </div>
  );
}
