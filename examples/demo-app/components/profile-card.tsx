"use client";

import { useEffect, useState } from "react";
import type { User } from "@/lib/db";

export function ProfileCard({ user }: { user: User }) {
  const [greeting, setGreeting] = useState("");
  useEffect(() => {
    setGreeting(`Welcome back, ${user.name}`);
  }, [user.name]);
  return (
    <section>
      <h1>{greeting}</h1>
      <p>{user.email}</p>
    </section>
  );
}
