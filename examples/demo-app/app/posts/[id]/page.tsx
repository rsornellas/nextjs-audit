import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { updatePost } from "../actions";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = await db.getPost(id);
  if (!post) notFound();
  return (
    <main>
      <h1>{post.title}</h1>
      <div dangerouslySetInnerHTML={{ __html: post.body }} />
      <form action={updatePost}>
        <input type="hidden" name="id" value={post.id} />
        <input name="title" defaultValue={post.title} />
        <textarea name="body" defaultValue={post.body} />
        <button type="submit">Save</button>
      </form>
    </main>
  );
}
