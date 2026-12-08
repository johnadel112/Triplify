import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth-provider";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SmoothScroll } from "@/components/smooth-scroll";
import "./tailwind.css";
import "./globals.css";
import "@fontsource-variable/geist";
export const metadata: Metadata = {
  title: {
    default: "Triplify — Explore exceptionally",
    template: "%s — Triplify",
  },
  description: "A considered way to plan your next journey.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <SmoothScroll>
          <AuthProvider>
            <SiteHeader />
            <main id="main">{children}</main>
            <SiteFooter />
          </AuthProvider>
        </SmoothScroll>
      </body>
    </html>
  );
}
