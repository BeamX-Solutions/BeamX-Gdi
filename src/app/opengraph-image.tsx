import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import {
  CARD_COLORS,
  COMPANY_NAME,
  SITE_HEADLINE,
  SITE_TITLE,
} from "@/lib/seo";

export const alt = SITE_TITLE;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Read once at module scope: the assets never depend on the request.
const fontDir = join(process.cwd(), "src", "pdf", "fonts");
const [semiBold, regular, logo] = await Promise.all([
  readFile(join(fontDir, "Montserrat-SemiBold.ttf")),
  readFile(join(fontDir, "Montserrat-Regular.ttf")),
  readFile(join(process.cwd(), "public", "brand", "logo.png"), "base64"),
]);

/**
 * The social card for WhatsApp, X and LinkedIn (spec 0018, AC-5): 1200 by 630, the logo
 * on its white badge, the headline in Montserrat on the brand blue, with the sky and
 * orange accents. Generated at build time.
 */
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        background: CARD_COLORS.royalBlue,
        color: CARD_COLORS.white,
        fontFamily: "Montserrat",
      }}
    >
      <div style={{ display: "flex" }}>
        <div
          style={{
            display: "flex",
            background: CARD_COLORS.white,
            borderRadius: 16,
            padding: "14px 22px",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`data:image/png;base64,${logo}`}
            width={175}
            height={80}
            alt={COMPANY_NAME}
          />
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        <div style={{ display: "flex", gap: 12 }}>
          <div
            style={{
              width: 96,
              height: 10,
              borderRadius: 5,
              background: CARD_COLORS.sky,
            }}
          />
          <div
            style={{
              width: 32,
              height: 10,
              borderRadius: 5,
              background: CARD_COLORS.orange,
            }}
          />
        </div>
        <div
          style={{
            fontSize: 76,
            fontWeight: 600,
            lineHeight: 1.1,
            maxWidth: 940,
          }}
        >
          {SITE_HEADLINE}
        </div>
        <div style={{ fontSize: 34, fontWeight: 400, maxWidth: 960 }}>
          Check an idea, measure your business health or build a marketing plan.
          Free to start.
        </div>
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: "Montserrat", data: semiBold, weight: 600, style: "normal" },
        { name: "Montserrat", data: regular, weight: 400, style: "normal" },
      ],
    },
  );
}
