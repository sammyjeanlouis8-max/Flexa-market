import { HomeProductCard } from "@/components/HomeProductCard";

const DEMO_POSTER =
  "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=600&q=80";

/** Sample MP4s for local muted autoplay QA (public domain / commons). */
const DEMO_TILES = [
  {
    id: 1,
    title: "Speaker demo A",
    price: "$39.00",
    image: DEMO_POSTER,
    video: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
  },
  {
    id: 2,
    title: "Speaker demo B",
    price: "$29.00",
    image: DEMO_POSTER,
    video: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.webm",
  },
  {
    id: 3,
    title: "Image only",
    price: "$15.00",
    image: DEMO_POSTER,
    video: null as string | null,
  },
  {
    id: 4,
    title: "Speaker demo C",
    price: "$49.00",
    image: DEMO_POSTER,
    video: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
  },
  {
    id: 5,
    title: "Fan",
    price: "$4.00",
    image: DEMO_POSTER,
    video: null as string | null,
  },
  {
    id: 6,
    title: "Headphones",
    price: "$59.00",
    image: DEMO_POSTER,
    video: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
  },
];

/**
 * Local QA surface for TikTok-style product tile autoplay.
 * Open `/dev/home-grid-video-preview` — muted loop, pause off-screen, single concurrent.
 */
export default function HomeGridVideoPreview() {
  return (
    <div className="min-h-screen bg-background p-4">
      <h1 className="mb-2 text-lg font-bold">Home grid product video preview</h1>
      <p className="mb-4 text-sm text-muted-foreground">
        Scroll the 3-column grid. Product videos autoplay muted at ≥60% visibility; only one plays
        at a time. Cover image shows while video loads.
      </p>
      <div className="fm-home-grid" data-home-grid-cols="3" data-testid="home-grid-video-preview">
        {DEMO_TILES.map((tile) => (
          <div key={tile.id} className="min-w-0">
            <HomeProductCard
              imageUrl={tile.image}
              formattedPrice={tile.price}
              title={tile.title}
              videoUrl={tile.video}
              onOpen={() => {}}
              testId={`preview-card-${tile.id}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
