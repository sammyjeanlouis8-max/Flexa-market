/** Alibaba-style Flexa Wholesale visual tokens (buyer browse chrome). */
export const ALIBABA = {
  orange: "#005C40",
  orangeDeep: "#004832",
  orangeSoft: "#E6F7EF",
  verified: "#00784F",
  leading: "#0B3B6B",
  ink: "#222222",
  muted: "#606B7A",
  meta: "#666666",
  line: "#EEEEEE",
  bg: "#F5F6F8",
  white: "#FFFFFF",
  danger: "#FF4D4F",
  lowTariff: "#005C40",
} as const;

export type ManufacturerFeedItem = {
  sellerId: number;
  name: string;
  avatar: string | null;
  verified: boolean;
  city: string | null;
  country: string | null;
  warehouseName: string | null;
  productCount: number;
  products: Array<{
    id: number;
    title: string;
    image: string | null;
    unitPrice: number;
    currency: string;
    minOrderQty: number;
    wholesaleUnitType: string;
  }>;
};
