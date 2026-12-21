import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Patch - Ireland's Community for Exceptional Young Technologists",
  description:
    "Patch is Ireland’s community for ambitious young technologists, scientists, and entrepreneurs.",
  // Patch's own favicon, as served by joinpatch.org.
  icons: {
    icon: { url: "/profile-assets/favicon.png", type: "image/png" },
  },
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
        {children}
      </body>
    </html>
  );
}
