/**
 * Local visual QA for TikTok-style in-grid product video autoplay.
 * Not linked from production navigation.
 */
import { HomeProductCard } from "@/components/HomeProductCard";

const SAMPLE =
  "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
/** Same-origin-friendly placeholder (Unsplash often ORB-blocked in headless QA). */
const POSTER =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="533" viewBox="0 0 400 533">
      <rect width="400" height="533" fill="#e5e7eb"/>
      <text x="200" y="270" text-anchor="middle" fill="#6b7280" font-family="sans-serif" font-size="22">Product</text>
    </svg>`,
  );

const tiles = [
  { id: 1, title: "Product with video A", price: "$12.99", video: SAMPLE },
  { id: 2, title: "Still image only", price: "$8.50", video: null as string | null },
  { id: 3, title: "Product with video B", price: "$19.00", video: SAMPLE },
  { id: 4, title: "Product with video C", price: "$5.25", video: SAMPLE },
  { id: 5, title: "Still image only", price: "$44.00", video: null as string | null },
  { id: 6, title: "Product with video D", price: "$3.99", video: SAMPLE },
];

export default function HomeGridVideoPreview() {
  return (
    <div className="min-h-dvh bg-[#EEEEEE] pb-24" data-testid="home-grid-video-preview">
      <div className="bg-white px-3 py-3 border-b">
        <h1 className="text-base font-bold">Home grid video autoplay</h1>
        <p className="text-xs text-muted-foreground mt-1">
          3 columns · muted loop while on screen · listing product video only
        </p>
      </div>
      <div className="fm-home-grid" data-home-grid-cols="3" data-testid="preview-home-grid">
        {tiles.map((tile) => (
          <div key={tile.id} className="min-w-0">
            <HomeProductCard
              imageUrl={POSTER}
              formattedPrice={tile.price}
              title={tile.title}
              videoUrl={tile.video}
              sponsored={tile.id === 1}
              onOpen={() => {}}
              testId={`preview-card-${tile.id}`}
            />
          </div>
        ))}
      </div>
      {/* Extra height so scroll can pause off-screen videos */}
      <div className="h-[120vh]" aria-hidden />
    </div>
  );
}
