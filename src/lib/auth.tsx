import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiResponseError, ApiUnavailable, apiClient, type AuthUser, type PermissionKey } from "@/lib/api";
import { clearOffline, loadOffline, offlineScope, purgeExpiredOffline } from "@/lib/cedulado-web";

type AuthContextValue = {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  login: (correo: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  canAccess: (module: AppModule) => boolean;
  can: (permission: PermissionKey) => boolean;
};

export type AppModule =
  | "dashboard"
  | "visitantes"
  | "registro"
  | "eventos"
  | "invitados"
  | "etiquetas"
  | "reportes"
  | "configuracion"
  | "usuarios"
  | "correo"
  | "asistencia";

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredSession(): { token: string | null; user: AuthUser | null } {
  if (typeof window === "undefined") return { token: null, user: null };
  const token = window.localStorage.getItem("cf-auth-token");
  const rawUser = window.localStorage.getItem("cf-auth-user");
  if (!token || !rawUser) {
    window.localStorage.removeItem("cf-auth-token");
    window.localStorage.removeItem("cf-auth-user");
    return { token: null, user: null };
  }
  try {
    return { token, user: JSON.parse(rawUser) as AuthUser };
  } catch {
    window.localStorage.removeItem("cf-auth-token");
    window.localStorage.removeItem("cf-auth-user");
    return { token: null, user: null };
  }
}

const modulePermission: Record<AppModule, PermissionKey> = {
  dashboard: "dashboard.view",
  visitantes: "visitors.view",
  registro: "visitors.register",
  eventos: "events.view",
  invitados: "guests.view",
  asistencia: "attendance.manage",
  etiquetas: "labels.view",
  reportes: "reports.view",
  configuracion: "settings.manage",
  usuarios: "users.manage",
  correo: "settings.manage",
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [storedSession] = useState(readStoredSession);
  const [token, setToken] = useState<string | null>(storedSession.token);
  const [user, setUser] = useState<AuthUser | null>(storedSession.user);
  const [loading, setLoading] = useState(!!storedSession.token);

  useEffect(() => {
    // Validate only the session that existed when the app opened. A successful
    // login already returns the current user and must not start a second request.
    if (!storedSession.token) {
      setLoading(false);
      return;
    }
    apiClient
      .me()
      .then((next) => {
        setUser(next);
        window.localStorage.setItem("cf-auth-user", JSON.stringify(next));
      })
      .catch(async (error) => {
        if (error instanceof ApiUnavailable || (error instanceof ApiResponseError && error.status >= 500)) {
          const eventMatch = /^\/eventos\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
          if (eventMatch && storedSession.user) {
            const state = await loadOffline(offlineScope(storedSession.user.id, eventMatch[1])).catch(() => null);
            if (state?.eventId === eventMatch[1]) return;
          }
          setToken(null);
          setUser(null);
          return;
        }
        await clearOffline().catch(() => {});
        window.localStorage.removeItem("cf-auth-token");
        window.localStorage.removeItem("cf-auth-user");
        setToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [storedSession]);

  useEffect(() => {
    const purge = () => { void purgeExpiredOffline().catch(() => {}); };
    purge();
    const timer = window.setInterval(purge, 30_000);
    window.addEventListener("focus", purge);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", purge);
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      loading,
      login: async (correo, password) => {
        const data = await apiClient.login({ correo, password });
        window.localStorage.setItem("cf-auth-token", data.token);
        window.localStorage.setItem("cf-auth-user", JSON.stringify(data.user));
        setToken(data.token);
        setUser(data.user);
      },
      logout: async () => {
        await clearOffline().catch(() => {});
        try {
          await apiClient.logout();
        } catch {
          /* La salida local sigue siendo válida. */
        }
        window.localStorage.removeItem("cf-auth-token");
        window.localStorage.removeItem("cf-auth-user");
        setToken(null);
        setUser(null);
      },
      can: (permission) =>
        !!user &&
        (user.rol === "Administrador" ||
          user.permisos?.includes("*") ||
          user.permisos?.includes(permission)),
      canAccess: (module) => {
        if (!user) return false;
        if (module === "correo") return user.rol === "Administrador";
        const permission = modulePermission[module];
        return (
          user.rol === "Administrador" ||
          user.permisos?.includes("*") ||
          user.permisos?.includes(permission)
        );
      },
    }),
    [loading, token, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}

export function firstAllowedPath(user: AuthUser | null) {
  if (!user) return "/login";
  const ordered: [AppModule, string][] = [
    ["dashboard", "/dashboard"],
    ["registro", "/registro"],
    ["visitantes", "/visitantes"],
    ["eventos", "/eventos"],
    ["invitados", "/invitados"],
    ["asistencia", "/asistencia"],
    ["etiquetas", "/etiquetas"],
    ["reportes", "/reportes"],
    ["configuracion", "/configuracion"],
    ["usuarios", "/usuarios"],
  ];
  for (const [module, path] of ordered) {
    const permission = modulePermission[module];
    if (
      user.rol === "Administrador" ||
      user.permisos?.includes("*") ||
      user.permisos?.includes(permission)
    )
      return path;
  }
  return "/login";
}

export function moduleForPath(pathname: string): AppModule | null {
  if (pathname.startsWith("/correo")) return "correo";
  if (pathname.startsWith("/dashboard")) return "dashboard";
  if (pathname.startsWith("/visitantes")) return "visitantes";
  if (pathname.startsWith("/registro")) return "registro";
  if (pathname.startsWith("/eventos")) return "eventos";
  if (pathname.startsWith("/invitados")) return "invitados";
  if (pathname.startsWith("/etiquetas")) return "etiquetas";
  if (pathname.startsWith("/reportes")) return "reportes";
  if (pathname.startsWith("/configuracion")) return "configuracion";
  if (pathname.startsWith("/usuarios")) return "usuarios";
  if (pathname.startsWith("/asistencia")) return "asistencia";
  return null;
}
