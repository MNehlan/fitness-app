import { useState, useEffect } from "react";
import axios from "axios";
import type { ReactNode } from "react";
import type { User, LoginCredentials, RegisterCredentials } from "../types/auth";
import { AuthContext } from "./useAuth";
import api from "../api/api";

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider = ({ children }: AuthProviderProps) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    const fetchUser = async () => {
      try {
        const response = await api.get("/auth/me", {
          signal: controller.signal,
        });
        setUser(response.data.data);
        setError(null);
      } catch (error) {
        if (axios.isCancel(error)) {
          return;
        }

        if (axios.isAxiosError(error) && error.response?.status === 401) {
          setUser(null);
          setError(null);
        } else {
          setError("Unable to verify your session. Please try again");
          console.error("Failed to check authentication:", error);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchUser();

    return () => {
      controller.abort();
    };
  }, []);

  const login = async (credentials: LoginCredentials) => {
    const response = await api.post("/auth/login", credentials);

    setUser(response.data.data);
    setError(null);
  };

  const register = async (data: RegisterCredentials) => {
    const response = await api.post("/auth/register", data);

    setUser(response.data.data);
    setError(null);
  };

  const logout = async () => {
    setError(null);
    await api.post("/auth/logout");
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, error, login, logout, register }}>
      {children}
    </AuthContext.Provider>
  );
};
