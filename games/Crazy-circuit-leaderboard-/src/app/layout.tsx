import type { Metadata, Viewport } from "next";
import "@fontsource/orbitron/500.css";
import "@fontsource/orbitron/700.css";
import "@fontsource/orbitron/900.css";
import "@fontsource/rajdhani/400.css";
import "@fontsource/rajdhani/500.css";
import "@fontsource/rajdhani/600.css";
import "@fontsource/rajdhani/700.css";
import "./globals.css";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: { default: "Crazy Circuit Leaderboard", template: "%s · Crazy Circuit" },
  description: "Every Point Changes Everything. A host-controlled live competition leaderboard.",
};

export const viewport: Viewport = {
  themeColor: "#060a19",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        {children}
        <Toaster
          theme="dark"
          position="top-right"
          toastOptions={{
            style: { background: "#101a3a", border: "1px solid rgba(34,230,255,0.35)", color: "#e8f1ff", fontFamily: "Rajdhani, sans-serif", fontSize: 16 },
          }}
        />
      </body>
    </html>
  );
}
