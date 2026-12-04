import { useContext, createContext } from "react";
import type { User, LoginCredentials, RegisterCredentials } from "../types/auth";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  error: string | null;
  login: (credentials: LoginCredentials) => Promise<void>;
  demoLogin: () => Promise<void>;
  logout: () => Promise<void>;
  register: (data: RegisterCredentials) => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | null>(null);

const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }

  return context;
};

export default useAuth;
