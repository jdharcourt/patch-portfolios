import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Patch People — Good people. Great possibilities.",
  description:
    "Meet the curious minds building what comes next. Personal portfolios from the Patch community.",
  icons: { icon: "/profile-assets/icon.svg" },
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
