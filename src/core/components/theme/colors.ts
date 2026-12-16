export const THEME_NAME = "Flevaro Green & White";

export const COLORS = {
  primary: "#064E3B",
  primaryDark: "#022C22",
  secondary: "#059669",
  violet: "#059669",
  primaryLight: "#D1FAE5",
  primaryXlight: "#F3FBF7",
  card: "#F3FBF7",
  accent: "#10B981",
  mint: "#6EE7B7",
  background: "#F3FBF7",
  white: "#FFFFFF",
  success: "#10B981",
  warning: "#EE9B00",
  dark_orange: "#CA6702",
  brown: "#BB3E03",
  danger: "#9B2226",
  bg: "#FFFFFF",

  figma_input_bg: "#FFFFFF",
  figma_btn_text: "#064E3B",
  figma_bg_from: "#F3FBF7",
  figma_bg_to: "#064E3B",
  figma_glass_bg: "rgba(255,255,255,0.22)",
  figma_sphere_light: "#6EE7B7",
  figma_sphere_dark: "#059669",

  info: "#10B981",
  c: "#F3FBF7",
  surface: "#FFFFFF",
  border: "#D1FAE5",
  text: "#022C22",
  muted: "#3D6B59",
  subtle: "#6B9484",
  anccent_green: "#064E3B",
  light_green: "#6EE7B7",
  light_yellow: "#E9D8A6",
  grey: "#EFEFEF",

  platform_facebook: "#1877F2",
  platform_instagram: "#E1306C",
  platform_whatsapp: "#25D366",
  platform_google: "#4285F4",
  platform_youtube: "#FF0000",
  platform_tiktok: "#010101",
  platform_twitter: "#1DA1F2",
  platform_linkedin: "#0A66C2",
  platform_snapchat: "#FFFC00",
  platform_pinterest: "#E60023",

  whatsapp: "#25D366",
  whatsapp_dark: "#128C7E",
  whatsapp_light: "#DCF8C6",
  instagram: "#E1306C",
  instagram_gradient: "radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285AEB 90%)",
};

export function getPlatformColor(platform?: string): string {
  if (!platform) return COLORS.primary;
  const key = `platform_${platform.toLowerCase()}` as keyof typeof COLORS;
  return (COLORS[key] as string | undefined) ?? COLORS.primary;
}
