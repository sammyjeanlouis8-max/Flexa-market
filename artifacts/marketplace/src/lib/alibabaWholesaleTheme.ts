/** Alibaba-style Flexa Wholesale visual tokens (buyer browse chrome). */
export const ALIBABA = {
  orange: "#FF6A00",
  orangeDeep: "#E85F00",
  orangeSoft: "#FFF4EC",
  verified: "#1677FF",
  leading: "#0B3B6B",
  ink: "#222222",
  muted: "#8C8C8C",
  meta: "#666666",
  line: "#EEEEEE",
  bg: "#F5F5F5",
  white: "#FFFFFF",
  danger: "#FF4D4F",
  lowTariff: "#FF6A00",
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
