import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseUrl, getSupabaseAnonKey } from "@/lib/env";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    getSupabaseUrl(),
    getSupabaseAnonKey(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // L'inscription directe par `supabase.auth.signUp` reste fermée (APP-02,
  // migration 053). `/inscription` crée une entreprise par le serveur, après
  // vérification de l'adresse, et seulement si la plateforme est ouverte (072).
  const publicPaths = ["/login", "/forgot-password", "/reset-password", "/auth", "/inscription", "/api/inscription"];
  const pathname = request.nextUrl.pathname;
  // Appelée par la minuterie du serveur, sans session : authentifiée par un
  // secret dans la route elle-même. Correspondance exacte, jamais par préfixe.
  const routesMachine = ["/api/facturation/tache-mensuelle"];
  const isPublic = routesMachine.includes(pathname)
    || publicPaths.some((p) => pathname === p || pathname.startsWith(p + "/"));

  if (!user && !isPublic) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
