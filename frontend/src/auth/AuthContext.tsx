import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, type User } from "../api/client";
import { AuthContext } from "./context";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .me()
      .then(setUser)
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 403) {
          setUser(null);
          return;
        }
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (
    email: string,
    password: string,
    organizationSlug: string,
  ) => {
    await api.csrf();
    const current = await api.login({
      email,
      password,
      organization_slug: organizationSlug,
    });
    setUser(current);
    return current;
  }, []);

  const register = useCallback(
    async (
      email: string,
      fullName: string,
      password: string,
      organizationSlug: string,
      phone?: string,
    ) => {
      await api.csrf();
      const current = await api.register({
        email,
        organization_slug: organizationSlug,
        full_name: fullName,
        password,
        phone,
      });
      setUser(current);
      return current;
    },
    [],
  );

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout }),
    [user, loading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

