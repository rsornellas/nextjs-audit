"use client";

import { deletePost } from "@/app/posts/actions";

export function DeleteButton({ id }: { id: string }) {
  return <button onClick={() => deletePost(id)}>Delete</button>;
}
