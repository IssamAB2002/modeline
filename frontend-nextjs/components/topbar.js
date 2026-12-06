import { getSettings } from "@/lib/settings";

// Static nav.js _buildTopbar: promo line from front-settings.home_topbar.
export async function Topbar() {
  const { home_topbar: text } = await getSettings();
  if (!text) return null;
  return <div className="topbar">{text}</div>;
}
