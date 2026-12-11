import { useState, type ImgHTMLAttributes } from "react";
import { ImageIcon, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { listingImageProps } from "@/lib/listingImage";

export type HomeProductProps = {
  imageUrl: string;
  formattedPrice: string;
  title: string;
  onOpen: () => void;
  /** Discrete Sponsored badge for paid Boost listings only */
  sponsored?: boolean;
  priority?: boolean;
  testId?: string;
};

/**
 * Home-only product tile: image (3:4) + price. No cart/title/flag/city/stock/fav.
 * Full ListingCard remains for search and other surfaces.
 */
export function HomeProductCard({
  imageUrl,
  formattedPrice,
  title,
  onOpen,
  sponsored = false,
  priority = false,
  testId,
}: HomeProductProps) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const imgProps = listingImageProps({ priority, variant: "card" });
  const showImg = Boolean(imageUrl?.trim()) && !failed;

  return (
    <button
      type="button"
      className="fm-home-card"
      onClick={onOpen}
      aria-label={`${title}, ${formattedPrice}`}
      data-testid={testId}
    >
      <div className="fm-home-image fm-desktop-uniform-media">
        {showImg ? (
          <img
            src={imageUrl}
            alt={title}
            loading={imgProps.loading}
            decoding={imgProps.decoding}
            sizes={imgProps.sizes}
            {...({ fetchPriority: imgProps.fetchPriority } as ImgHTMLAttributes<HTMLImageElement>)}
            onError={() => setFailed(true)}
          />
        ) : (
          <div className="fm-home-image-fallback" aria-hidden>
            <ImageIcon className="h-7 w-7 text-muted-foreground/50" />
          </div>
        )}
        {sponsored ? (
          <span className="fm-home-sponsored" data-testid="listing-boost-badge">
            <Zap className="h-2.5 w-2.5" aria-hidden />
            {t("listing.sponsored", { defaultValue: "Sponsored" })}
          </span>
        ) : null}
      </div>
      <div className="fm-home-price">{formattedPrice}</div>
    </button>
  );
}

export default HomeProductCard;
