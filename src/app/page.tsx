import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";

export default async function Home() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.profile.role === "super_admin") redirect("/admin");
  redirect("/app");
}
