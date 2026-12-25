import type { ShareCard } from "@/lib/share-card";
import { fitShareTitle, SHARE_SAFE_WIDTH } from "@/lib/share-title";

/**
 * The picture shown with a shared link. Drawn by `ImageResponse`, which knows
 * only inline styles and flex layout. All of it sits in the middle, because
 * many apps crop the sides.
 */
export function ShareCardImage({ card, avatar }: { card: ShareCard; avatar: string }) {
  const { text, size } = fitShareTitle(card.title);
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "48px 0",
        background: "#1a1a1a",
        color: "#f5f3f0",
        fontFamily: "Newsreader",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          width: SHARE_SAFE_WIDTH,
          minHeight: 40,
          color: "#f7a26e",
          fontFamily: "JetBrains Mono",
          fontSize: 30,
          textAlign: "center",
        }}
      >
        {card.label ?? ""}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: SHARE_SAFE_WIDTH }}>
        {/* A box per word, so that a line never breaks inside "Proof-of-Vulnerability". */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            columnGap: size * 0.22,
            fontSize: size,
            lineHeight: 1.08,
            letterSpacing: "-0.02em",
          }}
        >
          {text.split(" ").map((word, i) => (
            <span key={i}>{word}</span>
          ))}
        </div>
        {card.sentence && (
          <div style={{ display: "flex", marginTop: 20, color: "#bbb", fontSize: 42, lineHeight: 1.25, textAlign: "center" }}>
            {card.sentence}
          </div>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", columnGap: 20, fontFamily: "JetBrains Mono", fontSize: 32 }}>
        <div
          style={{
            width: 88,
            height: 88,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 44,
            background: "#fff",
            overflow: "hidden",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={avatar} alt="" width={109} height={109} style={{ flexShrink: 0 }} />
        </div>
        ttqteo.dev
      </div>
    </div>
  );
}
