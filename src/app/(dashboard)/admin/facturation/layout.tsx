import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** La base décide et refuse de toute façon : ici, on évite des pages vides. */
export default async function FacturationLayout({ children }: { children: React.ReactNode }) {
  const { data } = await (await createClient()).rpc("facturation_autorisee");
  if (data !== true) notFound();
  return children;
}
