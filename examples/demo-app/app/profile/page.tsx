import { db, getSession } from "@/lib/db";
import { ProfileCard } from "@/components/profile-card";

export default async function ProfilePage() {
  const session = await getSession();
  const user = await db.getUser(session.userId);
  if (!user) return <p>Not signed in.</p>;
  return <ProfileCard user={user} />;
}
