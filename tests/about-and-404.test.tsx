import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AboutPage from "@/app/about/page";
import NotFound from "@/app/not-found";
import { EMAIL, GITHUB_URL, LINKEDIN_URL } from "@/data/contact";

describe("/about", () => {
  it("marks its root so the shared footer is hidden", () => {
    const { container } = render(<AboutPage />);
    expect(container.firstElementChild).toHaveClass("own-footer");
    expect(container.querySelector(".page-frame")).not.toBeNull();
  });

  it("opens with an h1 About and the intro in serif", () => {
    render(<AboutPage />);
    expect(screen.getByRole("heading", { level: 1, name: "About" })).toBeInTheDocument();
    const intro = screen.getByText(/Master's student at UIT-VNU/);
    // The face is set once on the wrapper of the intro and inherited.
    expect(intro.closest(".font-serif")).not.toBeNull();
    expect(screen.getByText("I'm Tran Tu Quang.").closest(".font-serif")).not.toBeNull();
  });

  it("shows the Currently block as a mono label and plain lines", () => {
    render(<AboutPage />);
    const label = screen.getByText("currently");
    expect(label).toHaveClass("font-mono");
    const block = label.closest("section") as HTMLElement;
    expect(block).not.toBeNull();
    expect(within(block).getAllByRole("listitem").length).toBeGreaterThan(0);
    expect(block.textContent).not.toContain("—");
  });

  it("lists Education and Skills as rows with a mono label on the left", () => {
    render(<AboutPage />);
    const education = screen.getByRole("heading", { level: 2, name: "Education" });
    const educationRows = within(education.closest("section") as HTMLElement).getAllByRole("listitem");
    expect(educationRows).toHaveLength(3);
    expect(within(educationRows[0]).getByText("2025–2027")).toHaveClass("font-mono");
    expect(educationRows[0]).toHaveTextContent("Master of Information Technology @ UIT-VNU");

    const skills = screen.getByRole("heading", { level: 2, name: "Skills" });
    const skillRows = within(skills.closest("section") as HTMLElement).getAllByRole("listitem");
    expect(skillRows).toHaveLength(7);
    expect(within(skillRows[0]).getByText("languages")).toHaveClass("font-mono");
    expect(skillRows[0]).toHaveTextContent("TypeScript · Python · Go · Java");
  });

  it("ends with the contact scene: Say hello, the email, GitHub and LinkedIn", () => {
    render(<AboutPage />);
    expect(screen.getByRole("heading", { level: 2, name: "Say hello" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: EMAIL })).toHaveAttribute("href", `mailto:${EMAIL}`);
    expect(screen.getByRole("link", { name: "github/ttqteo" })).toHaveAttribute("href", GITHUB_URL);
    expect(screen.getByRole("link", { name: "linkedin/ttqteo" })).toHaveAttribute("href", LINKEDIN_URL);
  });

  it("has no reveal class (there is no RevealRoot here) and no Contact heading", () => {
    const { container } = render(<AboutPage />);
    expect(container.querySelector(".reveal")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Contact" })).not.toBeInTheDocument();
  });

  it("keeps the contact scene outside the page frame, at full width", () => {
    const { container } = render(<AboutPage />);
    const frame = container.querySelector(".page-frame") as HTMLElement;
    const scene = container.querySelector("footer#contact") as HTMLElement;
    expect(scene).not.toBeNull();
    expect(frame.contains(scene)).toBe(false);
  });
});

describe("the 404 page", () => {
  it("has an h1 Not found, one plain line and links home and to the blog", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading", { level: 1, name: "Not found" })).toBeInTheDocument();
    expect(screen.getByText("There is no page at this address.")).toBeInTheDocument();

    const home = screen.getByRole("link", { name: "← home" });
    expect(home).toHaveAttribute("href", "/");
    expect(home).toHaveClass("font-mono");
    const blog = screen.getByRole("link", { name: "blog →" });
    expect(blog).toHaveAttribute("href", "/blog");
    expect(blog).toHaveClass("font-mono");
  });

  it("has no Oops, no 404 display and no button", () => {
    const { container } = render(<NotFound />);
    expect(screen.queryByText(/Oops/)).not.toBeInTheDocument();
    expect(container.textContent).not.toContain("404");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("sits in the page frame", () => {
    const { container } = render(<NotFound />);
    expect(container.querySelector(".page-frame")).not.toBeNull();
  });
});
