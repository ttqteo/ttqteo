import type { ShareCard } from "@/lib/share-card";

/** The longest title in use is a paper's, at 88 characters: three lines at 76px. */
function titleSize(title: string): number {
  if (title.length <= 24) return 132;
  if (title.length <= 60) return 92;
  if (title.length <= 110) return 76;
  return 60;
}

/**
 * The picture shown with a shared link. Drawn by `ImageResponse`, which knows
 * only inline styles and flex layout.
 */
export function ShareCardImage({ card, avatar }: { card: ShareCard; avatar: string }) {
  const size = card.sentence ? 250 : titleSize(card.title);
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: card.sentence ? "20px 64px 48px" : "56px 64px 48px",
        background: "#1a1a1a",
        color: "#f5f3f0",
        fontFamily: "Newsreader",
      }}
    >
      {card.label && (
        <div style={{ display: "flex", color: "#f7a26e", fontFamily: "JetBrains Mono", fontSize: 30 }}>
          {card.label}
        </div>
      )}
      {/* A box per word, so that a line never breaks inside "Proof-of-Vulnerability". */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          columnGap: size * 0.22,
          // A big capital with an accent, such as Á, rises over its line.
          marginTop: card.label ? (size > 100 ? 40 : 22) : 0,
          fontSize: size,
          lineHeight: 1.06,
          letterSpacing: "-0.02em",
        }}
      >
        {card.title.split(/\s+/).map((word, i) => (
          <span key={i}>{word}</span>
        ))}
      </div>
      {card.sentence && (
        <div style={{ display: "flex", width: 760, marginTop: 22, color: "#bbb", fontSize: 44, lineHeight: 1.25 }}>
          {card.sentence}
        </div>
      )}
      <div
        style={{ position: "absolute", left: 64, bottom: 48, display: "flex", fontFamily: "JetBrains Mono", fontSize: 32 }}
      >
        ttqteo.dev
      </div>
      <div
        style={{
          position: "absolute",
          right: 64,
          bottom: 48,
          width: 168,
          height: 168,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 84,
          background: "#fff",
          overflow: "hidden",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={avatar} alt="" width={208} height={208} style={{ flexShrink: 0 }} />
      </div>
    </div>
  );
}
