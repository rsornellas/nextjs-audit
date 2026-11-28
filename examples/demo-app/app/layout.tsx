import { Header } from "@/components/header";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui", maxWidth: 720, margin: "0 auto", padding: 24 }}>
        <Header />
        {children}
      </body>
    </html>
  );
}
