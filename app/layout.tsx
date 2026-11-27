import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "RetainFlow — agreed work, accountable payments",
  description:
    "Private painting milestones, evidence review and payment accountability. Local Canton rehearsal.",
  icons: { icon: "/brand/mark.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG">
      <body>{children}</body>
    </html>
  );
}
