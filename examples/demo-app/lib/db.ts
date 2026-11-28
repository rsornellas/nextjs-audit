// In-memory "database" so the demo runs without setup.
export type User = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: "admin" | "member";
};

export type Post = { id: string; title: string; body: string; authorId: string };

const users: User[] = [
  { id: "u1", name: "Ada", email: "ada@example.com", passwordHash: "$2b$10$demo.hash.ada", role: "admin" },
  { id: "u2", name: "Linus", email: "linus@example.com", passwordHash: "$2b$10$demo.hash.linus", role: "member" },
];

let posts: Post[] = [
  { id: "p1", title: "Hello App Router", body: "Server Components by default.", authorId: "u1" },
  { id: "p2", title: "Caching in Next 16", body: "Opt in with use cache.", authorId: "u2" },
];

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const db = {
  async getUser(id: string) { await delay(300); return users.find((u) => u.id === id) ?? null; },
  async getPosts() { await delay(300); return posts; },
  async getPost(id: string) { await delay(300); return posts.find((p) => p.id === id) ?? null; },
  async getStats() { await delay(300); return { posts: posts.length, users: users.length }; },
  async deletePost(id: string) { await delay(100); posts = posts.filter((p) => p.id !== id); },
  async updatePost(id: string, data: Partial<Post>) {
    await delay(100);
    posts = posts.map((p) => (p.id === id ? { ...p, ...data } : p));
  },
};

// Pretend session: the signed-in user.
export async function getSession() { return { userId: "u2" }; }
