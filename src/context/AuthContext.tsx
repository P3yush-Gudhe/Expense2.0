import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  apiSignup,
  apiLogin,
  apiLoginDemo,
  apiGetMe,
  apiUpdateMe,
  getToken,
  setToken,
  clearToken,
  DEMO_EMAIL,
} from '../services/api';

// ─── Types ────────────────────────────────────────────────────────────────────
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  createdAt: string;
  onboardingComplete: boolean;
  currency: string;
  isDemo?: boolean;
}

interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string, remember?: boolean) => Promise<void>;
  loginDemo: () => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  updateUser: (updates: Partial<AuthUser>) => Promise<void>;
  completeOnboarding: (currency: string) => Promise<void>;
}

function mapUser(u: {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  createdAt: string;
  onboardingComplete: boolean;
  currency: string;
}): AuthUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    avatarColor: u.avatarColor,
    createdAt: u.createdAt,
    onboardingComplete: u.onboardingComplete,
    currency: u.currency,
    isDemo: u.email.toLowerCase() === DEMO_EMAIL,
  };
}

// ─── Context ──────────────────────────────────────────────────────────────────
const AuthContext = createContext<AuthContextType>({
  user: null, isAuthenticated: false, isLoading: true,
  login: async () => {}, loginDemo: async () => {}, signup: async () => {}, logout: () => {},
  updateUser: async () => {}, completeOnboarding: async () => {},
});

// ─── Provider ─────────────────────────────────────────────────────────────────
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const restore = async () => {
      const token = getToken();
      if (!token) {
        setIsLoading(false);
        return;
      }
      try {
        const { user: fetchedUser } = await apiGetMe();
        setUser(mapUser(fetchedUser));
      } catch {
        clearToken();
      } finally {
        setIsLoading(false);
      }
    };
    restore();
  }, []);

  const login = useCallback(async (email: string, password: string, _remember = false) => {
    const { token, user: loggedIn } = await apiLogin(email, password);
    setToken(token);
    setUser(mapUser(loggedIn));
  }, []);

  const loginDemo = useCallback(async () => {
    const { token, user: demoUser } = await apiLoginDemo();
    setToken(token);
    setUser(mapUser(demoUser));
  }, []);

  const signup = useCallback(async (name: string, email: string, password: string) => {
    const { token, user: created } = await apiSignup(name, email, password);
    setToken(token);
    setUser(mapUser(created));
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  const updateUser = useCallback(async (updates: Partial<AuthUser>) => {
    const { user: updated } = await apiUpdateMe(updates);
    setUser(prev => prev ? mapUser(updated) : prev);
  }, []);

  const completeOnboarding = useCallback(async (currency: string) => {
    await updateUser({ onboardingComplete: true, currency });
  }, [updateUser]);

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      loginDemo,
      signup,
      logout,
      updateUser,
      completeOnboarding,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
