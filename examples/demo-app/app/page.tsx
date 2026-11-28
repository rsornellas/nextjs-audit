import Link from "next/link";
import { db } from "@/lib/db";
import { DeleteButton } from "@/components/delete-button";

export default async function Home() {
  const posts = await db.getPosts();
  return (
    <main>
      <h1>Posts</h1>
      <ul>
        {posts.map((p) => (
          <li key={p.id}>
            <Link href={`/posts/${p.id}`}>{p.title}</Link> <DeleteButton id={p.id} />
          </li>
        ))}
      </ul>
    </main>
  );
}
