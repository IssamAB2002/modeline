import { getSettings } from "@/lib/settings";
import { SiteNavClient } from "@/components/site-nav-client";

// Server shell: reads the logo tagline from front-settings, the interactive
// parts (active link, cart badge, mobile menu) live in SiteNavClient.
export async function SiteNav() {
  const { home_nav_logo_tagline: tagline } = await getSettings();
  return <SiteNavClient tagline={tagline || "الأزياء التراثية الجزائرية"} />;
}
