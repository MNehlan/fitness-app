import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import type { ReactNode } from "react";
import type { User, LoginCredentials, RegisterCredentials } from "../types/auth";
import { AuthContext } from "./useAuth";
import api from "../api/api";
import { getApiErrorMessage } from "../utils/apiErrors";

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider = ({ children }: AuthProviderProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const interceptorId = api.interceptors.response.use(
      (response) => response,
      (requestError: unknown) => {
        if (axios.isAxiosError(requestError) && requestError.response?.status === 401) {
          const method = requestError.config?.method?.toLowerCase();
          const url = requestError.config?.url ?? "";
          const isAuthFormRequest = /\/auth\/(login|register|logout)(\/|$)/.test(url);
          const isWriteRequest = ["post", "put", "patch", "delete"].includes(method ?? "");

          if (isWriteRequest && !isAuthFormRequest) {
            setUser(null);
            setError(null);
            navigate("/login", { state: { from: location }, replace: true });
          }
        }

        return Promise.reject(requestError);
      },
    );

    return () => api.interceptors.response.eject(interceptorId);
  }, [location, navigate]);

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
          setError(getApiErrorMessage(error, "Unable to verify your session. Please try again."));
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

  const demoLogin = async () => {
    const response = await api.post("/auth/demo-login");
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
    <AuthContext.Provider value={{ user, loading, error, login, demoLogin, logout, register }}>
      {children}
    </AuthContext.Provider>
  );
};
