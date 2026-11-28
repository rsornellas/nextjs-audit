"use client";

import Link from "next/link";

export function Header() {
  return (
    <header style={{ display: "flex", gap: 16, marginBottom: 24 }}>
      <Link href="/">Posts</Link>
      <Link href="/dashboard">Dashboard</Link>
      <Link href="/profile">Profile</Link>
    </header>
  );
}
