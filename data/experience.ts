import { RESEARCH_YEARS, reviewLine } from "./research";

/**
 * The Experience timeline on the homepage.
 *
 * Source of truth is the resume itself — `2026_sacombank/2026_12_resume_java_sacombank.tex`
 * in the private CV repo. Every line here is a shortened restatement of a
 * bullet that is already in that file: nothing is added, and no number or
 * outcome appears here that is not on the submitted CV.
 *
 * The CV is not published to this site, so there is no download link. Anyone
 * who wants it writes to the address in the contact scene.
 */
export type Role = {
  /** Shown in the left gutter; an en dash, and "now" for the current role. */
  dates: string;
  title: string;
  company: string;
  /** One sentence. The CV carries the detail; this page carries the shape. */
  line: string;
};

export const roles: Role[] = [
  {
    dates: "Oct 2023 — now",
    title: "Full-stack Engineer",
    company: "MozoX Ltd.",
    line: "Java and Spring Boot services on a multi-tenant SIEM platform: log ingestion, threat detection, and the case work an SOC lives in. Lately session security and the move onto Kubernetes.",
  },
  {
    dates: "Jul 2025 — Sep 2026",
    title: "Backend Engineer (Freelance)",
    company: "vCyber",
    line: "Backend architecture and code review for a real-time chat platform — Socket.IO across instances, Redis, LiveKit for calls.",
  },
  {
    dates: "Sep 2025 — Jun 2026",
    title: "Software Engineer (Freelance)",
    company: "F&B Management System",
    line: "POS, HR and mobile ordering end to end: NestJS and PostgreSQL behind a React Native app.",
  },
  {
    dates: "Nov 2021 — Sep 2023",
    title: "Software Engineer",
    company: "TMA Solutions",
    line: "Multi-tenant microservices SaaS on Spring Cloud. Mentored backend interns.",
  },
];

/** The two sides the hero splits into, each branching to its own section. */
export type Lane = {
  id: string;
  label: string;
  headline: string;
  body: string;
  /** Two mono lines; rendered with `white-space: pre-line`. */
  meta: string;
  cta: string;
  href: string;
};

export const lanes: Lane[] = [
  {
    id: "engineer",
    label: "Engineer",
    headline: "Backend on a multi-tenant SIEM.",
    body: "At MozoX since 2023. Log ingestion, threat detection, and the services an SOC works in.",
    meta: "Java · Spring Boot · Kafka\nPostgres · Redis · Kubernetes",
    cta: "what i've built →",
    href: "#built",
  },
  {
    id: "researcher",
    label: "Researcher",
    headline: "Research on the software supply chain.",
    body: "Master's in IT at UIT–VNU, on the risks that come in with third-party code.",
    meta: [RESEARCH_YEARS, reviewLine].filter(Boolean).join("\n"),
    cta: "read the research →",
    href: "#research",
  },
];
