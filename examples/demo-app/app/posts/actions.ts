"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";

export async function deletePost(id: string) {
  await db.deletePost(id);
  revalidatePath("/");
}

export async function updatePost(formData: FormData) {
  const id = formData.get("id") as string;
  const title = formData.get("title") as string;
  const body = formData.get("body") as string;
  await db.updatePost(id, { title, body });
  revalidatePath(`/posts/${id}`);
}
