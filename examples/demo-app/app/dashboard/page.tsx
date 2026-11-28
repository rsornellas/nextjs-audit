import { db, getSession } from "@/lib/db";

export default async function Dashboard() {
  const session = await getSession();
  const user = await db.getUser(session.userId);
  const posts = await db.getPosts();
  const stats = await db.getStats();
  return (
    <main>
      <h1>Hi {user?.name}</h1>
      <p>{posts.length} posts · {stats.users} users</p>
    </main>
  );
}
