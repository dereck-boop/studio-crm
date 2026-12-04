// Kept out of the client ThemeToggle module so server code gets the real string, not a client reference.
// Renamed with the Workbook look (was "qh-theme") so every device starts on the new light sheet.
export const THEME_COOKIE = "qh-look";
export type Theme = "light" | "dark";
