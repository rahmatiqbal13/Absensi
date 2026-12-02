import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { resolveRouteAccess, type Role } from "@/lib/auth/route-access";
import { HR_MFA_AVAILABLE, mfaExempt } from "@/lib/auth/mfa-paths";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  const { data: userData } = await supabase.auth.getUser();
  let role: Role | null = null;
  if (userData.user) {
    const { data: employee } = await supabase
      .from("employees")
      .select("role, status")
      .eq("id", userData.user.id)
      .single();
    if (employee && employee.status !== "aktif") {
      // Signed in but deactivated -> bounce to login with a reason, unless already there.
      if (!request.nextUrl.pathname.startsWith("/login")) {
        return NextResponse.redirect(
          new URL("/login?reason=nonaktif", request.url),
        );
      }
    }
    role = employee && employee.status === "aktif" ? employee.role : null;
  }

  // Verifikasi dua langkah (0076): an HR / super admin login is held at
  // /verifikasi until the emailed code is entered. The database enforces the
  // same rule for its own role checks; this covers the app's service-role paths.
  if (HR_MFA_AVAILABLE && (role === "hr_admin" || role === "super_admin") && !mfaExempt(request.nextUrl.pathname)) {
    const { data: mfa, error } = await supabase.rpc("mfa_status");
    // Before migration 0076 the function doesn't exist: nothing to enforce.
    // Any other failure fails closed.
    const missing = error && (error.code === "PGRST202" || error.code === "42883");
    const status = mfa as { required?: boolean; verified?: boolean } | null;
    if ((error && !missing) || (status?.required && !status.verified)) {
      const to = new URL("/verifikasi", request.url);
      const next = request.nextUrl.pathname + request.nextUrl.search;
      if (request.method === "GET" && next !== "/") to.searchParams.set("next", next);
      return NextResponse.redirect(to);
    }
  }

  const decision = resolveRouteAccess(request.nextUrl.pathname, role);
  if (decision === "redirect-login") {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (decision === "redirect-employee-home") {
    return NextResponse.redirect(new URL("/absen", request.url));
  }
  if (decision === "redirect-admin-home") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|monitoring|sw.js|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};
