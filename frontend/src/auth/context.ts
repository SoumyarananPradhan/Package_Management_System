import { createContext } from "react";
import type { User } from "../api/client";

export type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (
    email: string,
    password: string,
    organizationSlug: string,
  ) => Promise<User>;
  register: (
    email: string,
    fullName: string,
    password: string,
    organizationSlug: string,
    phone?: string,
  ) => Promise<User>;
  logout: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);
