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

  // `/register` a été retiré : l'inscription publique est fermée (APP-02).
  // C'est la migration 053 qui la referme réellement — retirer la page ne fait
  // que supprimer le point d'entrée, `supabase.auth.signUp` restant appelable
  // directement avec la clé publique (piège n° 51).
  const publicPaths = ["/login", "/forgot-password", "/reset-password", "/auth"];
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
