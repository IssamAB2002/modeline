import { Spinner } from "@/components/decor";

// Shown inside the store chrome while a store page's server data loads.
// Shop page changes don't reach this: ShopBrowser navigates inside a
// transition and shows its own grid spinner.
export default function Loading() {
  return (
    <div style={{ minHeight: "50vh", display: "grid", placeItems: "center" }}>
      <Spinner />
    </div>
  );
}
